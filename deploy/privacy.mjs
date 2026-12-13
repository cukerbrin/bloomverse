import { existsSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { setTimeout, clearTimeout } from 'node:timers';
import { openJournal } from './privacy-journal.mjs';
import { serviceHttp } from './registration.mjs';

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const hash=value=>createHash('sha256').update(value).digest('hex');
const invalid={status:400,body:{error:'invalid-request'}};
const denied={status:403,body:{error:'verification-failed'}};
const offline={status:503,body:{error:'unavailable'}};
const paths=new Map([
  ['/api/beta/account/close',['close']],
  ['/api/rest/v1/rpc/bv_delete_my_data',['clear']],
  ['/api/rest/v1/rpc/bv_delete_my_post',['post','p_post_id']],
  ['/api/rest/v1/rpc/bv_delete_my_comment',['comment','p_comment_id']],
  ['/api/rest/v1/rpc/bv_delete_my_message',['message','p_message_id']],
  ['/api/rest/v1/rpc/bv_widget_revoke',['widget','p_id']],
]);

export function privacyRoute(path,method) {
  if (method==='DELETE' && /^\/api\/beta\/photos\/[0-9a-f-]{36}$/.test(path)) return ['photo',path.slice(-36)];
  return paths.get(path);
}

export function createPrivacy({directory,replica,serviceKey,publishableKey,upstreamPort=8080,fetchImpl=globalThis.fetch,
  retryMs=30000,onPause=()=>{},onResume=()=>{}}) {
  if (!serviceKey || !publishableKey) throw new Error('Privacy credentials unavailable');
  if (typeof replica?.sync!=='function') throw new Error('Independent journal backup required');
  const recoveryMarker=join(directory,'recovery.required');
  const journal=openJournal(directory);
  const service=serviceHttp({serviceKey,upstreamPort,fetchImpl});
  const userAuth=serviceHttp({serviceKey:publishableKey,upstreamPort,fetchImpl});
  let available=false, stopped=false, retry;
  let queue=Promise.resolve();
  function serialize(work) {
    const result=queue.then(work);
    queue=result.catch(()=>{});
    return result;
  }
  async function rpc(name,payload) {
    const result=await service('/rest/v1/rpc/bv_privacy_'+name,'POST',payload,8000);
    if (!result?.ok || result.data===undefined) throw new Error('Privacy database unavailable');
    return result.data;
  }
  async function replay({bind=false,recoveryTip}={},replicated=false) {
    journal.verify();
    const recovery=recoveryTip!==undefined;
    if (existsSync(recoveryMarker) && !recovery) throw new Error('Imported journal requires explicit recovery');
    if (!replicated) replica.sync(journal);
    if (recovery && recoveryTip!==journal.tip) throw new Error('Expected independent privacy journal tip');
    let head=await rpc('head',{p_genesis:bind||recovery?journal.at(0).digest:null});
    if (!Number.isSafeInteger(head?.position) || head.position<0 || journal.at(head.position)?.digest!==head.digest)
      throw new Error('Privacy checkpoint mismatch');
    // A known rollback is not an interrupted request. Require recovery mode
    // and an independently retained tip before changing the recovered copy.
    if (!recovery && head.position<journal.applied) throw new Error('Database rollback requires explicit recovery');
    if (recovery && await rpc('quarantine',{})!==true) throw new Error('Recovery quarantine failed');
    while (head.position<journal.length) {
      const row=journal.at(head.position+1);
      if (await rpc('apply',{p_position:row.position,p_previous:head.digest,p_digest:row.digest,
        p_event:JSON.parse(row.payload)})!==true) throw new Error('Privacy replay failed');
      head=row;
    }
    if (journal.length!==journal.applied) journal.acknowledge();
    if (recovery && existsSync(recoveryMarker)) unlinkSync(recoveryMarker);
    return journal.tip;
  }
  async function initialize(options) {
    return serialize(async()=>{
      available=false;
      const tip=await replay(options);
      available=true;
      return tip;
    });
  }
  function retryLater() {
    if (stopped || retry) return;
    retry=setTimeout(async()=>{
      retry=undefined;
      try {
        await initialize();
        if (!stopped) onResume();
      } catch { retryLater(); }
    },retryMs);
    retry.unref();
  }
  async function session(authorization) {
    if (typeof authorization!=='string' || authorization.length>6000 ||
        !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(authorization)) return null;
    const res=await fetchImpl('http://127.0.0.1:'+upstreamPort+'/auth/v1/user',{
      headers:{authorization,apikey:publishableKey},redirect:'error',cache:'no-store',signal:globalThis.AbortSignal.timeout(4000),
    });
    if (res.status===401 || res.status===403) return null;
    if (!res.ok) throw new Error('Auth unavailable');
    const user=await res.json();
    return user?.role==='authenticated' && !user.is_anonymous && uuid.test(user.id) ? user : null;
  }

  async function handle({route:[kind,field],authorization,body}) {
    const closing=kind==='close';
    const photo=kind==='photo';
    if (!available || stopped) return offline;
    if (!body || typeof body!=='object' || Array.isArray(body)) return invalid;
    const keys=Object.keys(body);
    const target=photo?field:field?body[field]:null;
    if (closing) {
      if (keys.length!==2 || body.confirm!=='CLOSE' || typeof body.password!=='string' ||
          !body.password || !body.password.isWellFormed() || Buffer.byteLength(body.password)>72) return invalid;
    } else if (keys.length!==(field&&!photo?1:0) ||
        (field && (typeof target!=='string'||!uuid.test(target)))) return invalid;
    try {
      const owner=await session(authorization);
      if (!owner) return {status:401,body:denied.body};
      if (closing) {
        if (!owner.email) return denied;
        // Do not infer ownership from the beta's auto-confirmed email flag.
        const auth=await userAuth('/auth/v1/token?grant_type=password','POST',
          {email:owner.email,password:body.password},6000);
        if (auth?.status===429) return {status:429,body:{error:'try-later'}};
        if (!auth || auth.status>=500) return offline;
        if (!auth.ok || !auth.data?.access_token || auth.data.user?.id!==owner.id ||
            auth.data.user.role!=='authenticated' || auth.data.user.is_anonymous) return denied;
      }
      return await serialize(async()=>{
        if (!available || stopped) return offline;
        const event=await rpc('plan',{p_user:owner.id,p_kind:kind,p_target:target});
        if (event===null) {
          if (photo) return {status:404,body:{error:'album-unavailable'}};
          if (closing || kind==='clear') return denied;
          return {status:200,body:kind==='widget'};
        }
        if (event.kind!==kind || event.subject!==hash(owner.id) ||
            event.target!==(target?hash(target):null) ||
            (event.invite!==null && !/^[a-f0-9]{64}$/.test(event.invite))) return offline;
        // Pause access if the DB cannot acknowledge the already-durable decision.
        let durable=false;
        try {
          journal.append({kind,subject:event.subject,target:event.target,invite:event.invite});
          journal.verify();
          replica.sync(journal);
          durable=true;
          await replay({},true);
        } catch {
          available=false;
          onPause();
          retryLater();
          return durable && closing ? {status:202,body:{status:'pending'}} : offline;
        }
        return {status:200,body:closing?{status:'closed'}:photo?{ok:true}:true};
      });
    } catch { return offline; }
  }
  return {
    initialize,handle,
    get ready() { return available && !stopped; },
    get tip() { return journal.tip; },
    async close() { stopped=true; clearTimeout(retry); await queue; journal.close(); },
  };
}
