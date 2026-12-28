import { beforeEach, expect, test } from 'vitest';
import { rememberPage, startPage } from '@/lib/start-page';

beforeEach(() => localStorage.clear());

test('welcomes new listeners, and others where they left off', () => {
  expect(startPage({ hasToken: false, hasWebPlayer: true })).toEqual({ view: 'welcome' });
  rememberPage({ view: 'web' });
  rememberPage({ view: 'search' });
  expect(startPage({ hasToken: false, hasWebPlayer: true })).toEqual({ view: 'web' });
  expect(startPage({ hasToken: false, hasWebPlayer: false })).toEqual({ view: 'welcome' });
  expect(startPage({ hasToken: false, hasWebPlayer: false, hasFiles: true })).toEqual({ view: 'songs' });
  rememberPage({ view: 'album', id: '1', source: 'library' });
  expect(startPage({ hasToken: false, hasWebPlayer: true })).toEqual({ view: 'songs' });
  expect(startPage({ hasToken: true, hasWebPlayer: true })).toEqual({ view: 'listen-now' });
});

test('starts phones with the page that leads to everything', () => {
  expect(startPage({ hasToken: false, hasWebPlayer: false, isPhone: true })).toEqual({ view: 'welcome' });
  rememberPage({ view: 'library' });
  expect(startPage({ hasToken: false, hasWebPlayer: false, isPhone: true })).toEqual({ view: 'library' });
});
