import { WEB_PLAYER_PARTITION, WEB_PLAYER_URL } from '@shared/web-player';
import { ChevronLeft, ChevronRight, House, RotateCw, WifiOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useUi, useHasWebPlayer } from '@/app/stores';
import { Button, IconButton } from '@/components/ui/buttons';
import { EmptyState } from '@/components/ui/feedback';

/** The functions of Electron's `<webview>` this uses. */
interface WebView extends HTMLElement {
  canGoBack(): boolean;
  canGoForward(): boolean;
  goBack(): void;
  goForward(): void;
  reload(): void;
  loadURL(url: string): Promise<void>;
}

type Trouble = 'offline' | 'crashed';

const ABORTED = -3;

/**
 * Apple's web player. Once opened it stays in the page, out of sight on other
 * pages, because taking it away would end the music.
 */
export function WebPlayerView() {
  const isShown = useUi((state) => state.route.view === 'web');
  const isOn = useHasWebPlayer();
  const [wasOpened, setWasOpened] = useState(false);
  if (isOn && isShown && !wasOpened) setWasOpened(true);
  // Taking the page away is what ends its music.
  if (!isOn && wasOpened) setWasOpened(false);
  if (!isOn || !wasOpened) return null;
  return (
    <section
      aria-label="Apple Music web player"
      inert={!isShown}
      className={`absolute inset-0 flex flex-col bg-canvas ${isShown ? '' : 'invisible'}`}
    >
      <Browser />
    </section>
  );
}

function Browser() {
  const view = useRef<WebView>(null);
  const [history, setHistory] = useState({ back: false, forward: false });
  const [isLoading, setLoading] = useState(true);
  const [trouble, setTrouble] = useState<Trouble | null>(null);

  useEffect(() => {
    const element = view.current!;
    const events = new AbortController();
    const on = (name: string, listener: (event: Event) => void) =>
      element.addEventListener(name, listener, { signal: events.signal });
    const readHistory = () => setHistory({ back: element.canGoBack(), forward: element.canGoForward() });
    on('did-start-loading', () => setLoading(true));
    on('did-stop-loading', () => setLoading(false));
    on('did-navigate', () => {
      setTrouble(null);
      readHistory();
    });
    on('did-navigate-in-page', readHistory);
    on('did-fail-load', (event) => {
      const { errorCode, isMainFrame } = event as Event & { errorCode: number; isMainFrame: boolean };
      if (isMainFrame && errorCode !== ABORTED) setTrouble('offline');
    });
    on('render-process-gone', () => setTrouble('crashed'));
    return () => events.abort();
  }, []);

  const retry = () => {
    setTrouble(null);
    view.current!.reload();
  };

  // Without a connection this fails, which `did-fail-load` reports as well.
  const goToStart = () => void view.current!.loadURL(WEB_PLAYER_URL).catch(() => undefined);

  return (
    <>
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-line px-3">
        <IconButton icon={ChevronLeft} label="Previous page" disabled={!history.back} onClick={() => view.current!.goBack()} />
        <IconButton icon={ChevronRight} label="Next page" disabled={!history.forward} onClick={() => view.current!.goForward()} />
        <IconButton icon={RotateCw} label="Reload" size={14} onClick={retry} />
        <IconButton icon={House} label="Start page" size={14} onClick={goToStart} />
        <p className="ml-2 truncate text-xs text-faint">music.apple.com, Apple’s own web player</p>
      </div>
      <div className="relative min-h-0 flex-1">
        {isLoading && !trouble && (
          <div role="status" aria-label="Loading Apple Music" className="absolute inset-x-0 top-0 z-10 h-0.5 animate-pulse bg-accent" />
        )}
        {/* Popups are for signing in. React drops the attribute unless it is text, whatever its types say. */}
        <webview
          ref={view as never}
          src={WEB_PLAYER_URL}
          partition={WEB_PLAYER_PARTITION}
          {...({ allowpopups: 'true' } as object)}
          className="absolute inset-0 flex size-full"
        />
        {trouble && (
          <div className="absolute inset-0 z-10 flex bg-canvas">
            <EmptyState
              icon={WifiOff}
              title={trouble === 'offline' ? 'Apple Music is out of reach' : 'Apple’s page stopped working'}
              action={
                <Button variant="primary" onClick={retry}>
                  Try Again
                </Button>
              }
            >
              {trouble === 'offline' ? 'Check your internet connection.' : 'Loading it again usually helps.'}
            </EmptyState>
          </div>
        )}
      </div>
    </>
  );
}
