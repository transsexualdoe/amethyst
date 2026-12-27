/** The selected rows of a table, with what is needed to extend the selection. */
export interface RowSelection {
  readonly keys: ReadonlySet<string>;
  /** Where a shift-selection starts. */
  readonly anchor: string | null;
  /** The row the arrow keys continue from. */
  readonly focus: string | null;
}

export const emptySelection: RowSelection = { keys: new Set(), anchor: null, focus: null };

export function clickRow(
  selection: RowSelection,
  rows: readonly string[],
  key: string,
  { extend, toggle }: { extend: boolean; toggle: boolean },
): RowSelection {
  if (extend) return extendTo(selection, rows, key);
  if (!toggle) return { keys: new Set([key]), anchor: key, focus: key };
  const keys = new Set(selection.keys);
  if (!keys.delete(key)) keys.add(key);
  return { keys, anchor: key, focus: key };
}

export function moveSelection(
  selection: RowSelection,
  rows: readonly string[],
  offset: number,
  extend: boolean,
): RowSelection {
  if (rows.length === 0) return emptySelection;
  const from = selection.focus === null ? -1 : rows.indexOf(selection.focus);
  const to = from === -1 ? 0 : Math.min(Math.max(from + offset, 0), rows.length - 1);
  const key = rows[to]!;
  return extend ? extendTo(selection, rows, key) : { keys: new Set([key]), anchor: key, focus: key };
}

export function selectAllRows(rows: readonly string[]): RowSelection {
  return { keys: new Set(rows), anchor: rows[0] ?? null, focus: rows.at(-1) ?? null };
}

/** Forgets rows that are no longer listed. */
export function reconcileSelection(selection: RowSelection, rows: readonly string[]): RowSelection {
  if (selection.keys.size === 0 && selection.focus === null) return selection;
  const listed = new Set(rows);
  const keys = [...selection.keys].filter((key) => listed.has(key));
  const keep = (key: string | null) => (key !== null && listed.has(key) ? key : (keys.at(-1) ?? null));
  const anchor = keep(selection.anchor);
  const focus = keep(selection.focus);
  if (keys.length === selection.keys.size && anchor === selection.anchor && focus === selection.focus) {
    return selection;
  }
  return { keys: new Set(keys), anchor, focus };
}

function extendTo(selection: RowSelection, rows: readonly string[], key: string): RowSelection {
  const to = rows.indexOf(key);
  const anchorIndex = selection.anchor === null ? -1 : rows.indexOf(selection.anchor);
  const from = anchorIndex === -1 ? to : anchorIndex;
  const range = rows.slice(Math.min(from, to), Math.max(from, to) + 1);
  return { keys: new Set(range), anchor: rows[from] ?? key, focus: key };
}
