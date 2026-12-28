import { useEffect, useState } from 'react';
import { ArrowRight, LoaderCircle, RefreshCw } from 'lucide-react';
import { Gem } from '@/components/shell/gem';
import { checkAccess, refresh, useConnection } from './store';
import { Library } from './views/library';
import { MiniPlayer } from './views/now-playing';

export function App() {
  const { library, error } = useConnection();
  useEffect(() => {
    if (!library) return;
    const check = () => {
      if (!document.hidden && !useConnection.getState().busy) void checkAccess();
    };
    const timer = setInterval(check, 20_000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [library]);

  if (!library) return <Pair />;
  return (
    <main className="phone">
      {error && <p className="error" role="alert">{error}</p>}
      <Library library={library} player={<MiniPlayer />} />
    </main>
  );
}

function Pair() {
  const { busy, error } = useConnection();
  const [code, setCode] = useState('');
  return (
    <main className="pair">
      <form onSubmit={event => {
        event.preventDefault();
        if (code.length === 8 && !busy) {
          setCode('');
          void refresh(code);
        }
      }}>
        <Gem className="size-16" />
        <div className="brand">Amethyst</div>
        <h1>Pair this phone</h1>
        <p>On your PC, open <strong>Settings → Phone access</strong> in Amethyst and enter the code here.</p>
        <label htmlFor="code">Pairing code</label>
        <input
          id="code" value={code} placeholder="XXXXXXXX" autoCapitalize="characters"
          autoComplete="off" autoCorrect="off" spellCheck={false} aria-describedby={error ? 'problem' : undefined}
          onChange={event => setCode(event.target.value.toUpperCase().replace(/\s/g, '').slice(0, 8))}
        />
        <button type="submit" className="primary" disabled={busy || code.length !== 8}>
          {busy ? <><LoaderCircle className="animate-spin" /> Connecting…</> : <>Pair <ArrowRight size={18} /></>}
        </button>
        {error && <p className="error" role="alert" id="problem">{error}</p>}
        {error && <button type="button" className="retry" disabled={busy} onClick={() => void refresh()}>
          <RefreshCw size={16} /> Retry connection
        </button>}
      </form>
    </main>
  );
}
