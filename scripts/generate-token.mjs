import { createPrivateKey, sign } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const ENV_FILE = '.env';
const DAY_SECONDS = 86_400;
/** Apple allows 15,777,000 seconds, which is a little over 182 days. */
const MAX_DAYS = 182;

/** A mistake in the setup, to be shown without a stack trace. */
class SetupError extends Error {}

/**
 * Makes an Apple Music developer token: a JWT signed with your MusicKit key.
 *
 * @param {{ teamId: string, keyId: string, privateKey: string, days: number, now?: number }} options
 * @returns {string}
 */
export function createDeveloperToken({ teamId, keyId, privateKey, days, now = Date.now() }) {
  if (!(days >= 1 && days <= MAX_DAYS)) {
    throw new SetupError(`APPLE_TOKEN_TTL_DAYS must be between 1 and ${MAX_DAYS}, because Apple refuses longer ones.`);
  }
  const issuedAt = Math.floor(now / 1000);
  const content = [
    { alg: 'ES256', kid: keyId, typ: 'JWT' },
    { iss: teamId, iat: issuedAt, exp: issuedAt + Math.floor(days * DAY_SECONDS) },
  ]
    .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url'))
    .join('.');
  // JWTs carry the two numbers of the signature side by side, not in Node's default DER form.
  const signature = sign('sha256', Buffer.from(content), { key: readKey(privateKey), dsaEncoding: 'ieee-p1363' });
  return `${content}.${signature.toString('base64url')}`;
}

/** @param {string} pem */
function readKey(pem) {
  let key;
  try {
    key = createPrivateKey(pem);
  } catch {
    // Handled below, together with keys of the wrong kind.
  }
  if (key?.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
    throw new SetupError('This file is not an Apple private key. It should be the AuthKey_XXXXXXXXXX.p8 from Apple.');
  }
  return key;
}

/**
 * Sets one value in the text of a .env file and keeps everything else as it is.
 *
 * @param {string} text
 * @param {string} name
 * @param {string} value
 * @returns {string}
 */
export function setEnvValue(text, name, value) {
  const line = `${name}=${value}`;
  const existing = new RegExp(`^${name}=.*$`, 'm');
  // A function, because "$" has a meaning in replacement strings. "." leaves out "\n" but not always "\r".
  if (existing.test(text)) return text.replace(existing, (old) => line + (old.endsWith('\r') ? '\r' : ''));
  const separator = text === '' || text.endsWith('\n') ? '' : '\n';
  return `${text}${separator}${line}\n`;
}

/** @param {string} name */
function read(name) {
  return process.env[name]?.trim() ?? '';
}

function main() {
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

  const missing = ['APPLE_TEAM_ID', 'APPLE_KEY_ID', 'APPLE_PRIVATE_KEY_PATH'].filter((name) => !read(name));
  if (missing.length > 0) {
    throw new SetupError(`Fill in ${missing.join(', ')} in ${resolve(ENV_FILE)} first. The README explains where to find them.`);
  }
  const keyPath = resolve(read('APPLE_PRIVATE_KEY_PATH'));
  if (!existsSync(keyPath)) throw new SetupError(`There is no private key at ${keyPath}. Check APPLE_PRIVATE_KEY_PATH.`);

  const days = Number(read('APPLE_TOKEN_TTL_DAYS') || 180);
  const token = createDeveloperToken({
    teamId: read('APPLE_TEAM_ID'),
    keyId: read('APPLE_KEY_ID'),
    privateKey: readFileSync(keyPath, 'utf8'),
    days,
  });

  const until = new Date(Date.now() + days * DAY_SECONDS * 1000).toLocaleDateString(undefined, { dateStyle: 'long' });
  if (process.argv.includes('--write')) {
    const text = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, 'utf8') : '';
    writeFileSync(ENV_FILE, setEnvValue(text, 'APPLE_DEVELOPER_TOKEN', token));
    console.log(`Saved a developer token to ${resolve(ENV_FILE)}. It is valid until ${until}.`);
  } else {
    // Only the token goes to the standard output, so that it can be piped.
    console.error(`Your developer token, valid until ${until}:\n`);
    console.log(token);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main();
  } catch (error) {
    if (!(error instanceof SetupError)) throw error;
    console.error(error.message);
    process.exitCode = 1;
  }
}
