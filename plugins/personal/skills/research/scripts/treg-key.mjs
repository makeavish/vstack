// Keychain is a local fallback only. No request fields select a service, account or command.
import {spawnSync} from 'node:child_process';
import {userInfo} from 'node:os';
import {join} from 'node:path';

function keychain({platform=process.platform,spawn=spawnSync},readPassword) {
  if (platform !== 'darwin') return;
  try {
    const {username,homedir} = userInfo();
    const args = ['find-generic-password','-s','vstack.research.treg','-a',username];
    if (readPassword) args.push('-w');
    args.push(join(homedir,'Library','Keychains','login.keychain-db'));
    const result = spawn('/usr/bin/security',args,{
      stdio:['ignore',readPassword ? 'pipe' : 'ignore','ignore'],encoding:'utf8',env:{},
      // macOS may ask for approval the first time security reads the password.
      timeout:readPassword ? 60000 : 5000,killSignal:'SIGKILL',maxBuffer:8192
    });
    if (!result.error && result.status === 0) return result;
  } catch { /* A missing account or blocked process leaves Treg unconfigured. */ }
}

export function tregKeyConfigured(options) {
  const {tregToken=process.env.TREG_TOKEN} = options;
  return tregToken === undefined ? !!keychain(options,false) : !!tregToken;
}

export function readTregKey(options) {
  const {tregToken=process.env.TREG_TOKEN} = options;
  return tregToken === undefined ? keychain(options,true)?.stdout.trim() : tregToken;
}
