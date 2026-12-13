import { createHash, randomBytes } from 'node:crypto';
import { serviceHttp } from './registration.mjs';

const digest = value => createHash('sha256').update(value, 'utf8').digest('hex');
const unavailable = {status:503, body:{error:'unavailable'}};
const invalid = {status:400, body:{error:'invalid-request'}};
const expired = {status:401, body:{error:'link-unavailable'}};
const avatars = new Set(['fred','bella','spike','monti','sana','ivy','zizi','lily','arlo','curly','gera']);
const personalities = new Set(['philosopher','restless','sleepy','grumpy','artist']);

export function createWidgetApi({ serviceKey, upstreamPort, fetchImpl }) {
  const request = serviceHttp({ serviceKey, upstreamPort, fetchImpl });
  return async function handle({ body, authorization }) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return invalid;
    const { action, code } = body;
    const claim = action === 'claim';
    if (claim) {
      if (authorization !== undefined || Object.keys(body).length !== 2 ||
          typeof code !== 'string' || !/^[0-9a-f]{64}$/.test(code)) return invalid;
    } else {
      if (!['refresh','unlink'].includes(action) || Object.keys(body).length !== 1) return invalid;
      if (typeof authorization !== 'string' || !/^Bearer [0-9a-f]{64}$/.test(authorization)) return expired;
    }
    if (!serviceKey) return unavailable;
    const token = claim ? randomBytes(32).toString('hex') : null;
    const result = await request('/rest/v1/rpc/bv_widget_device','POST',{
      p_action: action, p_digest: digest(claim ? code : authorization.slice(7)),
      p_new_digest: token ? digest(token) : null,
    });
    if (!result?.ok || result.data === undefined) return unavailable;
    const value = result.data;
    if (value === null) return expired;
    if (action === 'unlink') return value.ok === true ? {status:200,body:{ok:true}} : unavailable;
    if (value.version !== 1 || typeof value.plantId !== 'string' ||
        !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value.plantId) ||
        !avatars.has(value.avatar) || !personalities.has(value.personality)) return unavailable;
    const { version, plantId, avatar, personality } = value;
    return {status:200,body:{version, plantId, avatar, personality, ...(claim && {accessToken:token})}};
  };
}
