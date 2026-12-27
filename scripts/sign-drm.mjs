import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Apple's licence server only trusts players whose files carry a valid VMP
 * signature. castLabs makes these for free through its EVS service, which has
 * a Python tool and needs an account.
 */

export const INSTALL_HELP = [
  'castLabs EVS is not installed. It makes the signature that full songs need. Set it up once with:',
  '  python -m pip install --upgrade castlabs-evs',
  '  python -m castlabs_evs.account signup',
].join('\n');

const PYTHONS = [
  { command: 'python', options: [] },
  { command: 'python3', options: [] },
  { command: 'py', options: ['-3'] },
];

/** @typedef {(command: string, args: string[], isQuiet?: boolean) => boolean} Run */

/** @type {Run} */
function runCommand(command, args, isQuiet = false) {
  const env = { ...process.env };
  // An empty value would count as an answer, and the tool would not ask any more.
  for (const name of ['EVS_ACCOUNT_NAME', 'EVS_PASSWD']) if (!env[name]) delete env[name];
  return spawnSync(command, args, { env, stdio: isQuiet ? 'ignore' : 'inherit' }).status === 0;
}

/**
 * Signs the Electron app in a folder.
 *
 * @param {string} folder
 * @param {{ run?: Run }} [options]
 * @returns {'signed' | 'not-installed'}
 */
export function signPackage(folder, { run = runCommand } = {}) {
  const python = PYTHONS.find(({ command, options }) => run(command, [...options, '-c', 'import castlabs_evs'], true));
  if (!python) return 'not-installed';
  for (const task of ['sign-pkg', 'verify-pkg']) {
    if (!run(python.command, [...python.options, '-m', 'castlabs_evs.vmp', task, folder])) {
      throw new Error(`${folder} could not be signed. The lines above say why.`);
    }
  }
  return 'signed';
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  if (existsSync('.env')) process.loadEnvFile('.env');
  try {
    if (signPackage(resolve(process.argv[2] ?? 'node_modules/electron/dist')) === 'not-installed') {
      throw new Error(INSTALL_HELP);
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
