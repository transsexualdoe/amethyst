import { usePlayer } from '@/app/stores';
import { artworkUrl } from '@/musickit/mappers';

/** The playing album's colours behind the whole window, for the glass to pick up. */
export function Ambient() {
  const artwork = usePlayer((state) => state.current?.track.artwork);
  const url = artworkUrl(artwork, 160);
  return (
    <div className="ambient" aria-hidden>
      {url && <img key={url} src={url} alt="" />}
    </div>
  );
}
