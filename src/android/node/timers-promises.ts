/** `setTimeout` from `node:timers/promises`. */
function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => globalThis.setTimeout(resolve, milliseconds));
}

export { sleep as setTimeout };
