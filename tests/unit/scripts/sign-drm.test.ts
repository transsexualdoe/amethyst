import { expect, test, vi } from 'vitest';
import { signPackage } from '../../../scripts/sign-drm.mjs';

/** Answers like the commands on a computer with these programs installed. */
function computer({ pythons = ['python'], hasEvs = true, signs = true } = {}) {
  return vi.fn((command: string, args: string[]) => {
    if (!pythons.includes(command)) return false;
    if (args.includes('import castlabs_evs')) return hasEvs;
    return signs;
  });
}

test('signs a folder and checks the signature', () => {
  const run = computer();
  expect(signPackage('C:/app', { run })).toBe('signed');
  const steps = run.mock.calls.map(([, args]) => args.slice(-3)).slice(-2);
  expect(steps).toEqual([
    ['castlabs_evs.vmp', 'sign-pkg', 'C:/app'],
    ['castlabs_evs.vmp', 'verify-pkg', 'C:/app'],
  ]);
});

test('finds Python under its other names', () => {
  const run = computer({ pythons: ['py'] });
  expect(signPackage('C:/app', { run })).toBe('signed');
  expect(run.mock.lastCall![0]).toBe('py');
});

test('tells a missing tool from a failed signature', () => {
  expect(signPackage('C:/app', { run: computer({ hasEvs: false }) })).toBe('not-installed');
  expect(signPackage('C:/app', { run: computer({ pythons: [] }) })).toBe('not-installed');
  expect(() => signPackage('C:/app', { run: computer({ signs: false }) })).toThrow('could not be signed');
});
