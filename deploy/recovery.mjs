// Offline CLI. Never starts the gateway, Auth, push or database services.
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { log, error } from 'node:console';
import process from 'node:process';
import { createReplica, makeRecoveryKeys, restoreJournal, saveDump, loadDump, witnessTip } from './privacy-backup.mjs';
import { openJournal } from './privacy-journal.mjs';

const [command,...args]=process.argv.slice(2);
const archive=process.env.BLOOM_PRIVACY_ARCHIVE;
const witness=process.env.BLOOM_PRIVACY_WITNESS;
function paths(count) {
  if (args.length!==count || !args.every(isAbsolute)) throw new Error('Invalid absolute paths');
  return args;
}
try {
  if (command==='keygen') {
    const [offline]=paths(1);
    makeRecoveryKeys(offline);
    log('Keep recovery.pem offline. Transfer only public.pem to the operator.');
  } else if (command==='witness-tip') {
    paths(0);
    log(witnessTip(witness));
  } else if (command==='restore') {
    const [directory,offline]=paths(2);
    const tip=restoreJournal({directory,archive,witness,offline});
    log('Imported verified journal. Explicit recovery required.',tip);
  } else if (command==='enroll' || command==='verify') {
    const [directory,path]=paths(command==='enroll'?2:1);
    const journal=openJournal(directory);
    try {
      const replica=createReplica({directory,archive,witness,publicKey:path?readFileSync(path):undefined});
      replica.sync(journal);
      log('Verified through',journal.length,journal.tip);
    } finally { journal.close(); }
  } else if (command==='seal-dump'||command==='open-dump') {
    const name=args.pop();
    const [directory,path]=paths(2);
    if (!name) throw new Error('Missing backup name');
    if (command==='seal-dump') {
      if (statSync(path).size>128*1024*1024) throw new Error('Dump too large');
      saveDump(directory,archive,name,readFileSync(path));
    } else {
      writeFileSync(path,loadDump(directory,archive,name),{mode:0o600,flag:'wx',flush:true});
    }
    log('Dump completed');
  } else throw new Error('Unknown operation');
} catch {
  error('Recovery operation failed. Check paths, media, keys and integrity. Do not open the service.');
  process.exitCode=1;
}
