import { type LyricLine, type Lyrics, type LyricWord, plainLyrics } from './model';

/** Reads the timed-text XML that Apple uses for lyrics. */
export function parseTtml(xml: string): Lyrics | null {
  if (!xml.trim()) return null;
  const document = new DOMParser().parseFromString(xml, 'text/xml');
  if (document.getElementsByTagName('parsererror').length > 0) return null;

  const paragraphs = [...document.getElementsByTagName('p')];
  const lines: LyricLine[] = [];
  for (const paragraph of paragraphs) {
    const startMs = readTime(paragraph.getAttribute('begin'));
    if (startMs === null) return plainLyrics(paragraphs.map((element) => tidy(element.textContent ?? '')));
    const words = readWords(paragraph);
    const text = tidy(words.length > 0 ? words.map((word) => word.text).join('') : (paragraph.textContent ?? ''));
    if (!text) continue;
    const endMs = readTime(paragraph.getAttribute('end')) ?? startMs;
    lines.push({ startMs, endMs, text, ...(words.length > 0 && { words }) });
  }
  return lines.length > 0 ? { kind: 'synced', lines } : null;
}

/**
 * Collects the timed pieces of a line. A space between two pieces belongs to
 * the first; pieces without one between them are syllables of the same word.
 */
function readWords(parent: Element): LyricWord[] {
  const words: LyricWord[] = [];
  const addSpace = () => {
    const last = words.at(-1);
    if (last && !last.text.endsWith(' ')) last.text += ' ';
  };

  for (const node of parent.childNodes) {
    if (node.nodeType === 3) {
      if (/\s/.test(node.textContent ?? '')) addSpace();
      continue;
    }
    if (node.nodeType !== 1) continue;
    const element = node as Element;
    const startMs = readTime(element.getAttribute('begin'));
    const inner = readWords(element);
    if (inner.length > 0) {
      // Background vocals are a group of their own.
      addSpace();
      words.push(...inner);
    } else if (startMs !== null && element.textContent) {
      const endMs = readTime(element.getAttribute('end')) ?? startMs;
      words.push({ startMs, endMs, text: element.textContent });
    }
  }
  return words;
}

/** Reads `12.5`, `12.5s`, `1:02.5` and `1:02:03.5`. */
function readTime(value: string | null): number | null {
  if (!value) return null;
  const parts = value.replace(/s$/, '').split(':').map(Number);
  if (parts.some(Number.isNaN)) return null;
  return Math.round(parts.reduce((total, part) => total * 60 + part, 0) * 1_000);
}

function tidy(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}
