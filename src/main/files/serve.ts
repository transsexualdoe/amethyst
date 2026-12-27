import { FILES_SCHEME } from '@shared/files';
import { nativeImage, protocol } from 'electron';
import type { MusicFiles } from './music-files';
import { answerFileRequest } from './protocol';

const JPEG_QUALITY = 88;

/** Has to run before the app is ready. */
export function allowFilesScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: FILES_SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
    },
  ]);
}

/** Lets the app's own page play the listener's files. Apple's web player has a session of its own, without this. */
export function serveFiles(files: MusicFiles, origin: string): void {
  protocol.handle(FILES_SCHEME, (request) =>
    answerFileRequest(request, { find: (id) => files.find(id), origin, shrink }),
  );
}

function shrink(picture: Buffer, size: number): Buffer | null {
  const image = nativeImage.createFromBuffer(picture);
  if (image.isEmpty()) return null;
  const { width, height } = image.getSize();
  if (Math.max(width, height) <= size) return null;
  const small = image.resize({ ...(width >= height ? { width: size } : { height: size }), quality: 'good' });
  return small.toJPEG(JPEG_QUALITY);
}
