import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { inspectDeveloperToken } from '@shared/developer-token';
import { useApp, useSession, useSettings } from '@/app/stores';
import { HapticsSection } from '@/components/haptics/settings-section';
import { Button } from '@/components/ui/buttons';
import { DiscordIdRow } from './discord-id-row';
import { PluginsSection } from './plugins-section';
import { Row, Section } from './section';
import { TokenForm, TokenSummary } from './token-form';

/** What hardly anyone needs, out of the way until it is asked for. */
export function AdvancedSettings({ isOpenAtFirst }: { isOpenAtFirst: boolean }) {
  const [isOpen, setOpen] = useState(isOpenAtFirst);
  return (
    <>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setOpen(!isOpen)}
        className="flex items-center gap-1.5 self-start rounded-lg py-1 pr-2 font-semibold text-accent-ink hover:underline"
      >
        <ChevronRight size={16} aria-hidden className={`transition-transform ${isOpen ? 'rotate-90' : ''}`} />
        Advanced
      </button>
      {isOpen && (
        <>
          <DeveloperSection />
          <Section title="Discord application">
            <DiscordIdRow />
          </Section>
          <HapticsSection />
          <PluginsSection />
        </>
      )}
    </>
  );
}

function DeveloperSection() {
  const [openedAt] = useState(() => Date.now());
  const [isReplacing, setReplacing] = useState(false);
  const source = useSettings((state) => state.settings.developerToken.source);
  const token = useSettings((state) => state.developerToken);
  const drm = useSettings((state) => state.drm);
  const saveToken = useSettings((state) => state.saveToken);
  const { report: showProblem } = useApp();
  const report = token ? inspectDeveloperToken(token, openedAt, window.location.origin) : null;
  // A token can look right and still be refused by Apple, which shows only after saving it.
  const problem = useSession((state) => (state.phase === 'setup' || state.phase === 'failed' ? state.problem : null));

  return (
    <Section title="Apple developer">
      {report && !isReplacing ? (
        <Row
          title="Developer token"
          control={
            <div className="flex gap-2">
              {source === 'saved' && (
                <Button onClick={() => void saveToken(null).catch(showProblem)}>Remove</Button>
              )}
              <Button onClick={() => setReplacing(true)}>Replace…</Button>
            </div>
          }
        >
          <TokenSummary report={report} />
          <p className="text-faint">
            {source === 'environment' ? 'Read from APPLE_DEVELOPER_TOKEN.' : 'Stored encrypted on this PC.'}
          </p>
        </Row>
      ) : (
        <div className="px-4 py-3">
          <TokenForm />
        </div>
      )}
      {token && problem && (
        <p role="alert" className="px-4 py-3 text-warn">
          {problem}
        </p>
      )}
      <Row title="Full songs">
        {drm.state === 'ready'
          ? `Widevine ${drm.version} is installed. Playing full songs also needs a subscription and a signed copy of the app.`
          : `Only previews can play: ${drm.reason}`}
      </Row>
    </Section>
  );
}
