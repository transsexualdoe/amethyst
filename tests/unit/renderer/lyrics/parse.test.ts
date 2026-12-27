import { describe, expect, test } from 'vitest';
import { parseLrc } from '@/lyrics/lrc';
import { activeLineIndex, addInterludes } from '@/lyrics/model';
import { parseTtml } from '@/lyrics/ttml';

const wordTimed = `<tt xmlns="http://www.w3.org/ns/ttml" xmlns:itunes="http://music.apple.com/lyric-ttml-internal"
  xmlns:ttm="http://www.w3.org/ns/ttml#metadata" itunes:timing="Word" xml:lang="en">
  <head><metadata><ttm:agent type="person" xml:id="v1"/></metadata></head>
  <body dur="1:05.000">
    <div begin="10.500" end="20.000">
      <p begin="10.500" end="13.000" ttm:agent="v1"><span begin="10.500" end="11.000">Paper</span> <span begin="11.000" end="13.000">boats</span></p>
      <p begin="14.000" end="16.250"><span begin="14.000" end="16.250">sail</span><span ttm:role="x-bg"><span begin="15.000" end="16.000">(away)</span></span></p>
    </div>
    <div begin="1:00.000" end="1:05.000"><p begin="1:00.000" end="1:05.000">Fish &amp; chips</p></div>
  </body></tt>`;

describe('parseTtml', () => {
  test('reads lines, words and times', () => {
    const lyrics = parseTtml(wordTimed);
    expect(lyrics?.kind).toBe('synced');
    expect(lyrics?.lines.map(({ startMs, endMs, text }) => [startMs, endMs, text])).toEqual([
      [10_500, 13_000, 'Paper boats'],
      [14_000, 16_250, 'sail (away)'],
      [60_000, 65_000, 'Fish & chips'],
    ]);
    expect(lyrics?.lines[0]?.words).toEqual([
      { startMs: 10_500, endMs: 11_000, text: 'Paper ' },
      { startMs: 11_000, endMs: 13_000, text: 'boats' },
    ]);
  });

  test('keeps syllables of one word together', () => {
    const line = '<p begin="1.0" end="3.0"><span begin="1.0" end="2.0">Har</span><span begin="2.0" end="3.0">bour</span></p>';
    const lyrics = parseTtml(`<tt xmlns="http://www.w3.org/ns/ttml"><body><div>${line}</div></body></tt>`);
    expect(lyrics?.lines[0]?.text).toBe('Harbour');
  });

  test('shows lyrics without times as plain text', () => {
    const body = '<body><div><p>First</p><p>Second</p></div></body>';
    expect(parseTtml(`<tt xmlns="http://www.w3.org/ns/ttml">${body}</tt>`)).toMatchObject({
      kind: 'plain',
      lines: [{ text: 'First' }, { text: 'Second' }],
    });
  });

  test.each(['', 'not xml <', '<tt xmlns="http://www.w3.org/ns/ttml"><body/></tt>'])('returns nothing for %j', (xml) => {
    expect(parseTtml(xml)).toBeNull();
  });
});

describe('parseLrc', () => {
  test('reads times with hundredths or thousandths, and sorts repeated lines', () => {
    const lyrics = parseLrc('[ar:Somebody]\n[00:12.50]Paper boats\n[00:05.123][00:20.00]Come home\n');
    expect(lyrics?.kind).toBe('synced');
    expect(lyrics?.lines.map(({ startMs, endMs, text }) => [startMs, endMs, text])).toEqual([
      [5_123, 12_500, 'Come home'],
      [12_500, 20_000, 'Paper boats'],
      [20_000, 25_000, 'Come home'],
    ]);
  });

  test('uses empty lines as the end of the line before', () => {
    const lyrics = parseLrc('[00:01.00]Paper boats\n[00:04.00]\n[00:30.00]Come home');
    expect(lyrics?.lines.map(({ startMs, endMs, text }) => [startMs, endMs, text])).toEqual([
      [1_000, 4_000, 'Paper boats'],
      [30_000, 35_000, 'Come home'],
    ]);
  });

  test('applies the offset and drops word times', () => {
    const lyrics = parseLrc('[offset:+500]\n[00:10.00]<00:10.00> Paper <00:10.80> boats');
    expect(lyrics?.lines[0]).toMatchObject({ startMs: 9_500, text: 'Paper boats' });
  });

  test('reads text without times as plain lyrics', () => {
    expect(parseLrc('First\n\nSecond')).toMatchObject({ kind: 'plain', lines: [{ text: 'First' }, { text: '' }, { text: 'Second' }] });
  });

  test('keeps headings that name who sings', () => {
    const lyrics = parseLrc('[ti:Paper boats]\n[Verse 1: Gull]\nPaper boats\n[Chorus: Gull & Heron]\nCome home');
    expect(lyrics?.lines.map(({ text }) => text)).toEqual(['[Verse 1: Gull]', 'Paper boats', '[Chorus: Gull & Heron]', 'Come home']);
  });

  test('returns nothing when there is nothing to show', () => {
    expect(parseLrc(' \n[ar:Somebody]\n')).toBeNull();
  });
});

describe('following along', () => {
  const lines = [
    { startMs: 9_000, endMs: 11_000, text: 'one' },
    { startMs: 11_000, endMs: 13_000, text: 'two' },
    { startMs: 25_000, endMs: 27_000, text: 'three' },
  ];

  test.each([
    [0, -1],
    [9_000, 0],
    [12_999, 1],
    [20_000, 1],
    [90_000, 2],
  ])('at %d ms the active line is %d', (time, index) => {
    expect(activeLineIndex(lines, time)).toBe(index);
  });

  test('marks long breaks, including the introduction', () => {
    expect(addInterludes(lines).map((line) => line.text || `♪ ${line.startMs}-${line.endMs}`)).toEqual([
      '♪ 0-9000',
      'one',
      'two',
      '♪ 13000-25000',
      'three',
    ]);
  });
});
