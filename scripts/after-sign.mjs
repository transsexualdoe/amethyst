import { existsSync } from 'node:fs';
import { INSTALL_HELP, signPackage } from './sign-drm.mjs';

/**
 * Runs after electron-builder has finished the .exe. The DRM signature has to
 * come last, because any later change to the file would break it.
 *
 * @param {{ appOutDir: string }} context
 */
export default function afterSign({ appOutDir }) {
  if (existsSync('.env')) process.loadEnvFile('.env');
  if (signPackage(appOutDir) === 'not-installed') {
    console.warn(`\nThis build has no DRM signature, so expect it to play previews only.\n${INSTALL_HELP}\n`);
  }
}
