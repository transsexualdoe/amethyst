import { connect } from 'node:net';
import { join } from 'node:path';

const WAIT_MS = 1_000;

/** Where Discord listens. It takes the first of ten names that is free. */
function usualPaths(): string[] {
  const folder = process.env['XDG_RUNTIME_DIR'] ?? process.env['TMPDIR'] ?? '/tmp';
  return Array.from({ length: 10 }, (_, index) =>
    process.platform === 'win32' ? `\\\\?\\pipe\\discord-ipc-${index}` : join(folder, `discord-ipc-${index}`),
  );
}

/** Whether Discord is open on this PC. It only knocks, and says nothing. */
export async function isDiscordRunning(socketPath?: string): Promise<boolean> {
  const answers = await Promise.all((socketPath ? [socketPath] : usualPaths()).map(answersAt));
  return answers.includes(true);
}

function answersAt(path: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect(path);
    const done = (answered: boolean) => {
      socket.destroy();
      resolve(answered);
    };
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
    socket.setTimeout(WAIT_MS, () => done(false));
  });
}
