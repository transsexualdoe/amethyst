import { Music2 } from 'lucide-react';
import { useState } from 'react';
import type { Artwork as ArtworkInfo } from '@shared/track';
import { artworkUrl } from '@/musickit/mappers';

interface ArtworkProps {
  artwork: ArtworkInfo | undefined;
  /** Size on screen in pixels, which decides how big an image to load. */
  size: number;
  className?: string;
  isRound?: boolean;
}

/** Few different sizes, so that one download serves several places. */
const IMAGE_SIZES = [80, 160, 320, 640, 1200];

/** An album cover. It is always next to its title, so it needs no description. */
export function Artwork({ artwork, size, className = '', isRound = false }: ArtworkProps) {
  const pixels = size * window.devicePixelRatio;
  const url = artworkUrl(artwork, IMAGE_SIZES.find((candidate) => candidate >= pixels) ?? IMAGE_SIZES.at(-1)!);
  const [failedUrl, setFailedUrl] = useState<string>();

  return (
    <div
      className={`relative flex aspect-square shrink-0 items-center justify-center overflow-hidden bg-linear-to-br from-[#3a2a5c] to-[#1b1528] text-accent-ink/60 after:absolute after:inset-0 after:rounded-[inherit] after:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)] ${
        isRound ? 'rounded-full' : ''
      } ${className}`}
      style={artwork?.bgColor && url !== failedUrl ? { background: `#${artwork.bgColor}` } : undefined}
    >
      {url && url !== failedUrl ? (
        <img
          key={url}
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailedUrl(url)}
          className="size-full object-cover"
        />
      ) : (
        <Music2 className="size-2/5" strokeWidth={1.5} aria-hidden />
      )}
    </div>
  );
}
