import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export interface Tags {
  title?: string;
  artist?: string;
  album?: string;
  albumArtist?: string;
  genre?: string;
  track?: string;
  disc?: string;
  year?: string;
  picture?: Buffer;
}

const FRAMES: Record<Exclude<keyof Tags, 'picture'>, string> = {
  title: 'TIT2',
  artist: 'TPE1',
  album: 'TALB',
  albumArtist: 'TPE2',
  genre: 'TCON',
  track: 'TRCK',
  disc: 'TPOS',
  year: 'TYER',
};
/** One silent frame of MPEG-1 Layer III, 128 kbit/s at 44.1 kHz: 26 ms in 417 bytes. */
const SILENCE = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x00]), Buffer.alloc(413)]);
const FRAMES_PER_SECOND = 44_100 / 1_152;

/** The smallest valid PNG: one pixel. */
export const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkqPlfDwAD/gHqkmqVWwAAAABJRU5ErkJggg==',
  'base64',
);

function frame(id: string, body: Buffer): Buffer {
  const header = Buffer.alloc(10);
  header.write(id, 0, 'latin1');
  header.writeUInt32BE(body.length, 4);
  return Buffer.concat([header, body]);
}

/** A silent MP3 file with ID3v2.3 tags. */
export function mp3(tags: Tags | null = {}, seconds = 2): Buffer {
  const sound = Buffer.concat(Array.from({ length: Math.round(seconds * FRAMES_PER_SECOND) }, () => SILENCE));
  if (!tags) return sound;
  const frames = Object.entries(FRAMES).flatMap(([name, id]) => {
    const text = tags[name as keyof typeof FRAMES];
    return text ? [frame(id, Buffer.concat([Buffer.from([1, 0xff, 0xfe]), Buffer.from(text, 'utf16le')]))] : [];
  });
  if (tags.picture) {
    frames.push(frame('APIC', Buffer.concat([Buffer.from('\0image/png\0\x03\0', 'latin1'), tags.picture])));
  }
  const body = Buffer.concat(frames);
  const header = Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0]);
  for (let index = 0; index < 4; index += 1) header[6 + index] = (body.length >> (7 * (3 - index))) & 0x7f;
  return Buffer.concat([header, body, sound]);
}

export async function put(path: string, contents: Buffer | string): Promise<string> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, contents);
  return path;
}
