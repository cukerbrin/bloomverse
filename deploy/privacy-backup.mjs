// Off-host store for one gateway. Each encrypted record is published before its
// independent receipt. Only the offline recovery process needs the private key.
import { Buffer } from 'node:buffer';
import { constants, createCipheriv, createDecipheriv, createHash, createHmac, createPublicKey,
  generateKeyPairSync, hkdfSync, privateDecrypt, publicEncrypt, randomBytes, randomUUID } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync,
  realpathSync, renameSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, sep, dirname } from 'node:path';
import process from 'node:process';
import { openJournal, provisionJournal } from './privacy-journal.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const subkey = (key, use) => hkdfSync('sha256', key, '', 'bloomverse/recovery/v1/'+use, 32);
const check = ok => { if (!ok) throw new Error('Recovery storage verification failed'); };
const number = n => String(n).padStart(12,'0');
const oaep = key => ({key, padding:constants.RSA_PKCS1_OAEP_PADDING, oaepHash:'sha256'});
const read = path => {
  const info=lstatSync(path);
  check(info.isFile() && info.size>0 && info.size<=16384);
  return readFileSync(path);
};

function separate(...directories) {
  const paths=directories.map(dir=>{
    check(isAbsolute(dir) && lstatSync(dir).isDirectory());
    return realpathSync.native(dir);
  });
  for (const a of paths) for (const b of paths) {
    if (a===b) continue;
    const rel=relative(a,b);
    check(isAbsolute(rel) || rel==='..' || rel.startsWith('..'+sep));
  }
  check(new Set(paths).size===paths.length);
}

function publish(path,bytes) {
  // The archive is single-writer. Never replace an already published version.
  check(!existsSync(path));
  const temp=path+'.part-'+randomUUID();
  writeFileSync(temp,bytes,{mode:0o600,flag:'wx',flush:true});
  check(readFileSync(temp).equals(bytes));
  renameSync(temp,path);
  if (process.platform!=='win32') {
    const fd=openSync(dirname(path),'r');
    try { fsyncSync(fd); } finally { closeSync(fd); }
  }
  check(readFileSync(path).equals(bytes));
}

function encrypt(key, label, plain) {
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',subkey(key,'encryption'),iv);
  cipher.setAAD(Buffer.from(label));
  const data=Buffer.concat([cipher.update(plain),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),data]);
}
function decrypt(key,label,bytes) {
  check(bytes.length>28);
  const cipher=createDecipheriv('aes-256-gcm',subkey(key,'encryption'),bytes.subarray(0,12));
  cipher.setAAD(Buffer.from(label));
  cipher.setAuthTag(bytes.subarray(12,28));
  return Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]);
}

export function makeRecoveryKeys(offline) {
  mkdirSync(offline,{mode:0o700});
  const pair=generateKeyPairSync('rsa',{modulusLength:3072,
    publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}});
  publish(join(offline,'recovery.pem'),Buffer.from(pair.privateKey));
  publish(join(offline,'public.pem'),Buffer.from(pair.publicKey));
}

function receipt(key,box,position,encrypted,digest) {
  const proof=createHmac('sha256',subkey(key,'receipts'))
    .update(JSON.stringify([1,sha(box),position,sha(encrypted),digest])).digest('hex');
  return Buffer.from(JSON.stringify({version:1,position,digest,proof}));
}
function counts(archive,witness) {
  const count=(dir,ext)=>{
    const files=readdirSync(dir).filter(f=>f.endsWith(ext)).sort();
    files.forEach((name,i)=>check(name===number(i)+ext));
    return files.length;
  };
  return {records:count(archive,'.bv'), receipts:count(witness,'.ack')};
}

function readRow(archive,witness,key,box,position,committed) {
  const encrypted=read(join(archive,number(position)+'.bv'));
  const row=JSON.parse(decrypt(key,'event/'+position,encrypted).toString('utf8'));
  check(row.position===position && /^[a-f0-9]{64}$/.test(row.digest));
  const ack=receipt(key,box,position,encrypted,row.digest);
  if (committed) check(read(join(witness,number(position)+'.ack')).equals(ack));
  return {row,ack};
}

// Read on the separate receipt host. A hint alone is never authorization:
// both the archive and each MAC are verified again during import.
export function witnessTip(witness) {
  const names=readdirSync(witness).filter(name=>name.endsWith('.ack')).sort();
  check(names.length>0);
  names.forEach((name,i)=>check(name===number(i)+'.ack'));
  const latest=JSON.parse(read(join(witness,names.at(-1))).toString());
  check(latest.version===1 && latest.position===names.length-1 && /^[0-9a-f]{64}$/.test(latest.digest));
  return latest.digest;
}

// Only enrollment may populate blank stores. Normal operation fails closed if
// either mount disappears. It can finish a single interrupted publication.
export function createReplica({directory,archive,witness,publicKey}) {
  separate(directory,archive,witness);
  const key=read(join(directory,'privacy.key'));
  check(key.length===32);
  const envelope=join(archive,'journal.wrap');
  const enrolling=publicKey!==undefined;
  if (enrolling) {
    check(!readdirSync(archive).length && !readdirSync(witness).length);
    check(publicKey.toString().startsWith('-----BEGIN PUBLIC KEY-----'));
    const pub=createPublicKey(publicKey);
    check(pub.asymmetricKeyType==='rsa' && pub.asymmetricKeyDetails.modulusLength>=3072);
    publish(envelope,publicEncrypt(oaep(pub),key));
  }
  const box=read(envelope);
  let initial=enrolling;
  function sync(journal) {
    separate(directory,archive,witness);
    check(read(envelope).equals(box) && read(join(directory,'privacy.key')).equals(key));
    const {records,receipts}=counts(archive,witness);
    check(records>=receipts && records<=receipts+1 && records<=journal.length+1);
    if (!initial) check(receipts>0 && receipts>=journal.applied+1 && receipts>=journal.length);
    for(let i=0;i<=journal.length;i++) {
      const expected=journal.at(i);
      if (i>=records) {
        const bytes=encrypt(key,'event/'+i,Buffer.from(JSON.stringify(expected)));
        publish(join(archive,number(i)+'.bv'),bytes);
      }
      const {row,ack}=readRow(archive,witness,key,box,i,i<receipts);
      check(row.payload===expected.payload && row.digest===expected.digest);
      if (i>=receipts) publish(join(witness,number(i)+'.ack'),ack);
    }
    initial=false;
  }
  return {sync};
}

export function restoreJournal({directory,archive,witness,offline}) {
  // A fresh destination only. No connection to Auth or Postgres from here.
  check(isAbsolute(directory) && !existsSync(directory));
  separate(archive,witness,offline);
  const box=read(join(archive,'journal.wrap'));
  const key=privateDecrypt(oaep(read(join(offline,'recovery.pem'))),box);
  check(key.length===32);
  const {records,receipts}=counts(archive,witness);
  check(records>0 && records===receipts);
  const rows=Array.from({length:records},(_,i)=>readRow(archive,witness,key,box,i,true).row);
  mkdirSync(directory,{mode:0o700});
  separate(directory,archive,witness,offline);
  publish(join(directory,'recovery.required'),Buffer.from('1'));
  provisionJournal(directory,key);
  const journal=openJournal(directory);
  try {
    for (const row of rows) {
      if (row.position) journal.append(JSON.parse(row.payload));
      check(journal.tip===row.digest && journal.at(row.position).payload===row.payload);
    }
    journal.verify();
    createReplica({directory,archive,witness}).sync(journal);
    return journal.tip;
  } finally { journal.close(); }
}

// For small beta dumps. The dump itself is NOT the authoritative deletion log.
export function saveDump(directory,archive,name,bytes) {
  separate(directory,archive);
  check(/^[a-z0-9-]{1,80}$/.test(name) && bytes.length<=128*1024*1024 && bytes.subarray(0,5).toString()==='PGDMP');
  const encrypted=encrypt(read(join(directory,'privacy.key')),'dump/'+name,bytes);
  publish(join(archive,name+'.dump.enc'),encrypted);
}
export function loadDump(directory,archive,name) {
  separate(directory,archive);
  check(/^[a-z0-9-]{1,80}$/.test(name));
  const path=join(archive,name+'.dump.enc');
  const st=lstatSync(path);
  check(st.isFile() && st.size<=128*1024*1024+28);
  const data=decrypt(read(join(directory,'privacy.key')),'dump/'+name,readFileSync(path));
  check(data.subarray(0,5).toString()==='PGDMP');
  return data;
}
