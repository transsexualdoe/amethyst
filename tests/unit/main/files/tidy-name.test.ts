import { expect, test } from 'vitest';
import { partsOf } from '../../../../src/main/files/details';
import { nameFrom } from '../../../../src/main/files/soundcloud';
import { dividedName, tidyArtist, tidyName } from '../../../../src/main/files/tidy-name';

const DIVIDER = '⊹₊ ˚‧︵‿₊୨ ᰔ ୧₊‿︵‧ ˚ ₊⊹';

test('takes the artist and the song from between the ornaments, and drops the rest', () => {
  const name = ` Paper Lanterns ${DIVIDER} Glass Harbour ${DIVIDER} thanks for 1k plays`;
  expect(dividedName(name)).toEqual({ artist: 'Paper Lanterns', title: 'Glass Harbour' });
  expect(tidyName(name)).toBe('Paper Lanterns - Glass Harbour');
  expect(tidyName(`${DIVIDER} Paper Lanterns ${DIVIDER} Glass Harbour ${DIVIDER}`)).toBe('Paper Lanterns - Glass Harbour');
  for (const divider of ['★★★', '✧･ﾟ: *✧･ﾟ:*', '꒰ঌ ♡ ໒꒱ ⋆｡˚', '~~~', '･ﾟ⋆ ☾ ⋆ﾟ･', '𓆩♡𓆪 ⋆ 𓂃']) {
    expect(tidyName(`Paper Lanterns ${divider} Glass Harbour`), divider).toBe('Paper Lanterns - Glass Harbour');
  }
});

test('knows an artist and a song that already have a dash between them', () => {
  expect(tidyName(`Paper Lanterns - Glass Harbour ${DIVIDER} thanks for 1k plays`)).toBe('Paper Lanterns - Glass Harbour');
  expect(partsOf(`gull - Paper Lanterns ${DIVIDER} Glass Harbour ${DIVIDER} free [2082129306]`)).toEqual([
    'gull',
    'Paper Lanterns',
    'Glass Harbour',
  ]);
});

test('does not take a remark for the song', () => {
  expect(dividedName(`Glass Harbour ${DIVIDER} slowed + reverb`)).toBeNull();
  expect(tidyName(`Glass Harbour ${DIVIDER} slowed + reverb`)).toBe('Glass Harbour');
  expect(tidyName(`Glass Harbour ${DIVIDER} (Official Audio)`)).toBe('Glass Harbour');
});

test.each([
  ['☆ marlow ☆', 'marlow'],
  ['Marlow♡ (Remix)', 'Marlow (Remix)'],
  ['marlow 🍵 ‧₊˚ ✩', 'marlow'],
  ['♱GLASS🕊HARBOUR♱', 'GLASS HARBOUR'],
  ['🌱🧁~𝗚𝗹𝗮𝘀𝘀 𝗛𝗮𝗿𝗯𝗼𝘂𝗿~🧁🌱', 'Glass Harbour'],
  ['╭ ⊹ 𝐌𝐚𝐫𝐥𝐨𝐰 ⊹ ╯', 'Marlow'],
  ['꒪   ╌ glass harbour！！ ╌   ꒪', 'glass harbour！！'],
  ['Marlow (⊙▂⊙✖ )', 'Marlow'],
  ['MARLOW - GLASS HARBOUR (＃＞＜)', 'MARLOW - GLASS HARBOUR'],
  ['Marlow ☆ - Glass Harbour 🎵 (REMIX)', 'Marlow - Glass Harbour (REMIX)'],
  ['Marlow™', 'Marlow'],
  ['៙  ̴̀   ♯ ៙ — Glass Harbour', 'Glass Harbour'],
  ['Marlow🏴󠁧󠁢󠁳󠁣󠁴󠁿 ❤️', 'Marlow'],
  ['\u200Emarlow', 'marlow'],
])('takes the ornaments off %s', (name, tidy) => {
  expect(tidyName(name)).toBe(tidy);
});

test.each([
  'Björk Þór & Søn: “Glass” Harbour! (feat. Reed) [2019] #1',
  'Весна ⟨slowed + reverb⟩',
  '失われた港 ロストハーバー',
  'ท่าเรือแก้ว',
  'ଗୀତ ୧୨',
  'Marlow × Reed · Harbour • Live',
  'Nocturne in C♯ minor',
  'It´s 20° – 50% ÷ 2',
  'I ♥ Harbours',
  '††† - Glass Harbour',
  'f***ing harbour ... *live*',
  '★',
  '☆☆☆',
])('leaves %s alone', (name) => {
  expect(tidyName(name)).toBe(name);
});

test('never splits inside brackets or the name of an artist', () => {
  expect(tidyName('Glass Harbour (Marlow ★★★ remix)')).toBe('Glass Harbour (Marlow remix)');
  expect(tidyArtist('Marlow ⊹₊˚‧ Reed ୨ৎ')).toBe('Marlow Reed');
  expect(tidyArtist('☆☆☆')).toBe('☆☆☆');
});

test('leaves no double spaces behind', () => {
  expect(partsOf('Marlow - Glass Harbour _ Live (feat. Reed) (Slowed)')).toEqual(['Marlow', 'Glass Harbour Live (Slowed)']);
});

test('tidies what SoundCloud says as well', () => {
  expect(nameFrom(`Paper Lanterns ${DIVIDER} Glass Harbour`, 'gull')).toEqual({ artist: 'Paper Lanterns', title: 'Glass Harbour' });
  expect(nameFrom('Glass Harbour ♡', '☆ gull ☆')).toEqual({ artist: 'gull', title: 'Glass Harbour' });
});
