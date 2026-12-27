import { Tile } from '@/components/browse/tile';
import type { Collection } from '@/musickit/collections';
import { TileGrid } from './tile-grid';

interface AlbumGridProps {
  label: string;
  items: readonly Collection[];
  showYear?: boolean;
}

export function AlbumGrid({ label, items, showYear = false }: AlbumGridProps) {
  return (
    <TileGrid label={label} items={items}>
      {(item, size) => <Tile item={item} size={size} showYear={showYear} />}
    </TileGrid>
  );
}
