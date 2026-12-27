import { extname } from 'node:path';

/** The formats Chromium can play. */
const SONGS: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.wav': 'audio/wav',
  '.weba': 'audio/webm',
};

export function isSong(name: string): boolean {
  return extname(name).toLowerCase() in SONGS;
}

export function songType(path: string): string {
  return SONGS[extname(path).toLowerCase()] ?? 'application/octet-stream';
}
