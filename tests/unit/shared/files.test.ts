import { expect, test } from 'vitest';
import { isUnknown } from '../../../src/shared/files';
import { isSameTrack } from '../../../src/shared/track';
import { track } from '../../support/tracks';

test('tells real names from what programs write when there is none', () => {
  for (const none of ['', '  ', 'Unknown', 'unknown artist', '<Unknown>', '[Unknown Album]']) expect(isUnknown(none)).toBe(true);
  for (const name of ['!!!', '???', '椎名林檎', 'The Unknown', 'Unknown Mortal Orchestra']) expect(isUnknown(name)).toBe(false);
});

test('compares songs by what they say, not by the order it is in', () => {
  const song = track('A', { genre: 'Pop', artwork: { url: 'x' } });
  const { title, ...rest } = song;
  expect(isSameTrack(song, { ...rest, artwork: { url: 'x' }, title })).toBe(true);
  expect(isSameTrack(song, { ...song, artwork: { url: 'y' } })).toBe(false);
  const { genre: _gone, ...without } = song;
  expect(isSameTrack(song, without)).toBe(false);
});
