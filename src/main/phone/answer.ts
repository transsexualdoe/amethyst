import { readFile } from 'node:fs/promises';
import { phonePolicy } from '@shared/csp';
import { FILES_SCHEME } from '@shared/files';
import type { ListenEvent } from '@shared/listen-tracker';
import type { PhoneLibrary } from '@shared/phone';
import { z } from 'zod';
import { contentType, resolveAsset } from '../app-files';
import type { SongFile } from '../files/music-files';
import { answerFileRequest } from '../files/protocol';
import { isHomeAddress, isOwnHost } from './network';
import type { Pairing } from './pairing';

export interface PhoneServices {
  root: string;
  pairing: Pairing;
  addresses: () => string[];
  library: () => PhoneLibrary | Promise<PhoneLibrary>;
  find: (id: string) => SongFile | undefined;
  shrink: (picture: Buffer, size: number) => Buffer | null;
  onSong: () => void;
  /** A phone played or skipped a song from the library. */
  onHeard: (key: string, event: ListenEvent) => Promise<void>;
}

interface RequestServices extends PhoneServices {
  port: number;
  /** Attach the transfer to its phone before waiting for a file to open. */
  onAuthorized?: (id: string) => void;
}

const COOKIE = 'amethyst_phone';
const MAX_BODY = 1024;
const TOO_BIG = Symbol('too big');
/** The phone never says when: the PC's clock counts. */
const heardSchema = z.object({ id: z.string().regex(/^[\w-]+$/), event: z.enum(['played', 'skipped']) });

export async function answerPhone(request: Request, from: string | undefined, services: RequestServices): Promise<Response> {
  if (!isHomeAddress(from)) return empty(403);
  const { headers, method } = request;
  const host = headers.get('host') ?? undefined;
  if (!isOwnHost(host, services.addresses(), services.port)) return empty(403);
  const origin = 'http://' + host;
  const { pathname, search } = new URL(request.url);
  if (method === 'POST' && pathname === '/pair') {
    if (headers.get('origin') !== origin) return empty(403);
    return pair(request, services.pairing);
  }
  if (method === 'POST' && pathname === '/heard') {
    if (headers.get('origin') !== origin) return empty(403);
    return heard(request, services);
  }
  if (method === 'GET' && (pathname === '/' || pathname === '/apple-touch-icon.png' || /^\/assets\/[\w.-]+$/.test(pathname))) {
    return asset(services.root, pathname === '/' ? '/phone.html' : pathname);
  }
  if (method !== 'GET' && method !== 'HEAD') return empty(404);
  const file = /^\/(song|cover)\/([\w-]+)$/.exec(pathname);
  if (!file && pathname !== '/library') return empty(404);

  const phone = pairedPhone(request, services.pairing);
  if (!phone) return empty(401);
  services.onAuthorized?.(phone);
  if (!file) {
    if (method === 'HEAD') return empty(200);
    return Response.json(await services.library(), { headers: { 'Cache-Control': 'no-store' } });
  }

  const [, kind, id] = file;
  const address = `${FILES_SCHEME}://${kind}/${id}${search}`;
  const result = await answerFileRequest(new Request(address, { method, headers }), {
    find: services.find, shrink: services.shrink, origin,
  });
  // A browser must check its cookie again, even if the cover has not changed.
  result.headers.set('Cache-Control', 'no-store');
  if (method === 'HEAD') return new Response(null, { status: result.status, headers: result.headers });
  if (kind === 'song' && result.ok) services.onSong();
  return result;
}

function pairedPhone({ headers }: Request, pairing: Pairing): string | null {
  const key = headers.get('cookie')?.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
  return pairing.check(key) ?? null;
}

async function heard(request: Request, services: RequestServices): Promise<Response> {
  const phone = pairedPhone(request, services.pairing);
  if (!phone) return empty(401);
  services.onAuthorized?.(phone);
  const body = await readJson(request);
  if (body === TOO_BIG) return empty(413);
  const message = heardSchema.safeParse(body);
  if (!message.success) return empty(400);
  const { id, event } = message.data;
  if (!services.find(id)) return empty(404);
  await services.onHeard('file:' + id, event);
  return empty(204);
}

/** The message in a request; `undefined` if it cannot be understood. */
async function readJson(request: Request): Promise<unknown> {
  if (Number(request.headers.get('content-length')) > MAX_BODY) return TOO_BIG;
  const reader = request.body?.getReader();
  if (!reader) return undefined;
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) return TOO_BIG;
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return undefined;
  }
}

async function pair(request: Request, pairing: Pairing): Promise<Response> {
  const body = await readJson(request);
  if (body === TOO_BIG) return empty(413);
  if (!body || typeof body !== 'object' || !('code' in body) || typeof body.code !== 'string') return empty(403);
  const key = await pairing.pair(body.code, request.headers.get('user-agent') ?? '');
  if (!key) return empty(403);
  const response = empty(204);
  response.headers.set('Set-Cookie', `${COOKIE}=${key}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000`);
  return response;
}

async function asset(root: string, pathname: string): Promise<Response> {
  const path = resolveAsset(root, pathname);
  if (!path) return empty(404);
  const contents = await readFile(path).catch(() => null);
  if (!contents) return empty(404);
  return new Response(new Uint8Array(contents), {
    headers: {
      'Content-Type': contentType(path),
      'Content-Security-Policy': phonePolicy(),
      // Keep the pairing POST's Origin while withholding the PC address from cover sites.
      'Referrer-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-cache',
    },
  });
}

function empty(status: number): Response {
  return new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });
}
