import { useFiles } from '@/app/stores';
import { formatCount } from '@/lib/format';

/** Reading a big folder takes a while the first time. */
export function ScanProgress() {
  const scan = useFiles((state) => state.scan);
  // Looking through folders without news is over in a moment.
  if (!scan || scan.total === 0) return null;
  const { done, total } = scan;
  return (
    <div role="status" className="shrink-0 px-4 py-2 text-sm text-dim">
      Reading {done} of {formatCount(total, 'song')}
      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-fill-strong">
        <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${(done / total) * 100}%` }} />
      </div>
    </div>
  );
}
