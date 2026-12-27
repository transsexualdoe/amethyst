import { describe, expect, test, vi } from 'vitest';
import { PlayerController } from '@/musickit/player';
import { createSessionStore } from '@/stores/session';
import { apiError } from '../../../support/fake-api';
import { fakeMusicKit, FakeMusicKitInstance } from '../../../support/fake-musickit';

const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const now = Math.floor(Date.now() / 1_000);
const token = (expiresIn: number, claims: object = {}) =>
  [
    encode({ alg: 'ES256', kid: 'ABC123DEFG' }),
    encode({ iss: 'TEAM123456', iat: now - 60, exp: now + expiresIn, ...claims }),
    'c2ln',
  ].join('.');

function open(options: { answer?: () => Promise<{ data: unknown }>; load?: () => Promise<never> } = {}) {
  const instance = new FakeMusicKitInstance();
  instance.api = { music: options.answer ?? (async () => ({ data: { data: [{}] } })) };
  const player = new PlayerController();
  const onSignedOut = vi.fn();
  const onSignedIn = vi.fn();
  const store = createSessionStore({
    player,
    loadMusicKit: options.load ?? (async () => fakeMusicKit(instance)),
    appVersion: '1.0.0',
    onSignedIn,
    onSignedOut,
  });
  return { instance, player, store, actions: store.getState(), onSignedIn, onSignedOut };
}

describe('session store', () => {
  test('asks for a token when there is none', async () => {
    const { store, actions } = open();
    await actions.connect(null);
    expect(store.getState()).toMatchObject({ phase: 'setup', problem: null });
  });

  test('explains an expired token without contacting Apple', async () => {
    const load = vi.fn(() => Promise.reject(new Error('should not load')));
    const { store, actions } = open({ load: load as never });
    await actions.connect(token(-10));
    expect(store.getState().phase).toBe('setup');
    expect(store.getState().problem).toMatch(/expired/i);
    expect(load).not.toHaveBeenCalled();
  });

  test('explains a token that only works on another website', async () => {
    const { store, actions } = open();
    await actions.connect(token(86_400, { origin: ['https://music.example.com'] }));
    expect(store.getState().phase).toBe('setup');
    expect(store.getState().problem).toMatch(/another website/i);
  });

  test('connects with a good token and reads who is signed in', async () => {
    const { instance, store, actions, onSignedIn } = open();
    instance.isAuthorized = true;
    instance.storefrontId = 'gb';
    await actions.connect(token(86_400));
    expect(store.getState()).toMatchObject({ phase: 'ready', isSignedIn: true, storefront: 'gb' });
    await vi.waitFor(() => expect(store.getState().hasSubscription).toBe(true));
    expect(onSignedIn).toHaveBeenCalledTimes(1);
  });

  test('goes back to setup when Apple rejects the token', async () => {
    const { store, actions } = open({ answer: () => Promise.reject(apiError(401, 'UNAUTHORIZED_ERROR')) });
    await actions.connect(token(86_400));
    expect(store.getState().phase).toBe('setup');
    expect(store.getState().problem).toMatch(/did not accept/i);
  });

  test('offers to try again when Apple cannot be reached', async () => {
    const { store, actions } = open({ load: () => Promise.reject(new TypeError('Failed to fetch')) });
    await actions.connect(token(86_400));
    expect(store.getState().phase).toBe('failed');
    expect(store.getState().problem).toMatch(/connection/i);
  });

  test('signs in and out', async () => {
    const { store, actions, onSignedIn, onSignedOut } = open();
    await actions.connect(token(86_400));
    expect(onSignedOut).toHaveBeenCalledTimes(1);
    await actions.signIn();
    expect(store.getState()).toMatchObject({ isSignedIn: true, isSigningIn: false });
    expect(onSignedIn).toHaveBeenCalledTimes(1);
    await actions.signOut();
    expect(store.getState().isSignedIn).toBe(false);
    expect(onSignedOut).toHaveBeenCalledTimes(2);
  });

  test('closing the sign-in window is not an error', async () => {
    const { instance, store, actions } = open();
    await actions.connect(token(86_400));
    instance.authorize = () => Promise.reject(Object.assign(new Error('closed'), { reason: 'AUTHORIZATION_ERROR' }));
    await expect(actions.signIn()).resolves.toBeUndefined();
    expect(store.getState()).toMatchObject({ isSignedIn: false, isSigningIn: false });
  });
});
