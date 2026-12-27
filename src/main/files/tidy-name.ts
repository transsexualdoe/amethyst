// Names of uploads are often decorated: “ARTIST ⊹₊ ˚‧︵‿₊୨ ᰔ ୧₊‿︵‧ ˚ ₊⊹ TITLE ♡”. This takes the ornaments off.

/** Symbols, but not those that names are written with, such as × ° ´ ♯ or arrows. */
const SYMBOL =
  '(?![\\u0000-\\u00FF\\u2190-\\u22FF\\u266D-\\u266F\\uFF00-\\uFFEF])[\\p{So}\\p{Sk}\\p{Sm}\\p{Pc}]|[⊹⋆⋅∘∙⊙⊚⊛∗∴∵∩∪⊂⊃∞‧⁎⁑※꧁꧂༺༻༄༅៙៚⸼⸙\\uFE30-\\uFE4F]';
/** Letters of scripts that nobody names songs in, and pairs of letters that make a bow or a butterfly. */
const DRAWING =
  '[\\p{Script=Egyptian_Hieroglyphs}\\p{Script=Linear_A}\\p{Script=Linear_B}\\p{Script=Bamum}\\p{Script=Batak}\\p{Script=Lepcha}]|𝜗𝜚|[୨౨]ৎ|ʚ|ɞ';
/** Other letters are ornaments only when they stand alone. */
const LONE =
  '(?<![\\p{L}\\p{M}\\p{N}])(?=[\\p{L}\\p{N}])[\\p{Script=Oriya}\\p{Script=Bengali}\\p{Script=Telugu}\\p{Script=Kannada}\\p{Script=Lao}\\p{Script=Thai}\\p{Script=Tibetan}\\p{Script=Tai_Le}\\p{Script=Balinese}\\p{Script=Mongolian}](?![\\p{L}\\p{M}\\p{N}])';
const ORNAMENT = `(?:${SYMBOL}|${DRAWING}|${LONE})`;
/** What belongs to the ornaments only beside one: dashes, dots, and the invisible parts of emoji. */
const BESIDE = '[\\s~*|‹›•·･｡°_\\-–—\\u2190-\\u21FF\\u200D\\u{E0020}-\\u{E007F}]|(?<![\\uFF66-\\uFF9D])ﾟ|(?<=\\s)[♭♮♯](?=\\s)|(?<![\\p{L}\\p{N}\\p{M}])\\p{M}';
const AFTER = `${BESIDE}|\\p{M}|[.:,](?![\\p{L}\\p{N}])`;

const ORNAMENTS = new RegExp(`(?:${BESIDE})*${ORNAMENT}(?:${ORNAMENT}|${AFTER})*|\\s[~=*|+^-]{3,}\\s`, 'gu');
/** Emoji do not count, because several in a row often stand within a title. */
const COUNTED = new RegExp(`(?!\\p{Emoji_Presentation})(?:${ORNAMENT}|[~=*|+^•·･ﾟ｡°:])`, 'gu');
const MIN_DIVIDER = 3;

const INVISIBLE = /[\u00AD\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\uFEFF]|\u20E3|\uFE0E|\uFE0F/g;
const BLANK = /[\u2800\u3164\uFFA0]/g;
/** Letters that Unicode has a second time in bold, italic or in a circle. */
const FANCY_LETTERS = /(?!𝜗𝜚|(?<=𝜗)𝜚)[\u{1D400}-\u{1D7FF}ℂℊ-ℓℕℙ-ℝℤℨℬℭℯ-ℱℳℴ\u24B6-\u24E9]/gu;
/** Brackets around nothing but symbols, such as a face. */
const FACE = /[([（【][^\p{L}\p{N}()[\]（）【】]*[)\]）】]/gu;
const HAS_WORD = /[\p{L}\p{N}]/u;
/** Said about a song, and not the name of one. */
const REMARK =
  /^[([]?\s*((official|lyrics?|audio|video|visuali[sz]er|music|hd|hq|4k|free|download|dl|slowed|sped|speed|up|down|reverb|reverbed|nightcore|bass|boosted|super|ultra|instrumental|remix|edit|loop|1 hour|version|out now|and|n|x)\b[\s+&,/|.-]*)+[)\]]?$/i;
const DASH = /\s[-–—]\s/;
/** Download tools put a number at the end, and the uploader in front. */
const DOWNLOAD = /\[[\w-]{5,}\]\s*$/;
/** No name can hold this. */
const DIVIDER = '\0';

/** The artist and the title, when a row of ornaments divides them. What comes after those is dropped. */
export function dividedName(name: string): { artist: string; title: string } | null {
  const parts = takeApart(name);
  if (parts.length < 2) return null;
  const [artist, title] = parts as [string, string];
  return DASH.test(artist) || REMARK.test(title) ? null : { artist, title };
}

/** The name without ornaments, as “Artist - Title” when those divided it. */
export function tidyName(name: string): string {
  const parts = takeApart(name);
  const [first, second] = parts;
  if (first === undefined) return name;
  if (second === undefined || REMARK.test(second)) return first;
  // An artist and a title are there already, unless the first of them is the uploader.
  return DASH.test(first) && !DOWNLOAD.test(name) ? first : `${first} - ${second}`;
}

/** The name of someone, which ornaments decorate but do not divide. */
export function tidyArtist(name: string): string {
  return takeApart(name).join(' ') || name;
}

function takeApart(name: string): string[] {
  const text = name
    .replace(INVISIBLE, '')
    .replace(BLANK, ' ')
    .replace(FANCY_LETTERS, (letter) => letter.normalize('NFKC'))
    .replace(FACE, (face) => (/[^\s\p{P}\p{ASCII}\u0080-\u00FF]/u.test(face) ? '' : face));
  return text
    .replace(ORNAMENTS, (run: string, ...rest) => {
      const at = rest.find((value) => typeof value === 'number')!;
      // “I ♥ Harbours” would be another name without it.
      if (/^\s[♥♡❤]\s$/.test(run) && /\b(I|we|you)$/i.test(text.slice(0, at))) return run;
      const isInBrackets = countOf(text.slice(0, at), /[([（【]/g) > countOf(text.slice(0, at), /[)\]）】]/g);
      if (!isInBrackets && countOf(run, COUNTED) >= MIN_DIVIDER) return DIVIDER;
      if (!isInBrackets && DASH.test(run)) return ' - ';
      return /^[\s)\]）】!?.,]|^$/.test(text.slice(at + run.length)) ? '' : ' ';
    })
    .split(DIVIDER)
    .map((part) => part.replace(/^(\s|[-–—]\s)+|(\s|\s[-–—])+$/g, ''))
    .filter((part) => HAS_WORD.test(part));
}

function countOf(text: string, pattern: RegExp): number {
  return text.match(pattern)?.length ?? 0;
}
