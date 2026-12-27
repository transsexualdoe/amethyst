/// <reference types="vite/client" />
import type { AmethystBridge } from '@shared/bridge';

declare global {
  interface Window {
    /** Put here by the preload script. */
    readonly amethyst: AmethystBridge;
  }
}
