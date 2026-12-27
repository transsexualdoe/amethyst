import { useId, useState } from 'react';
import { inspectDeveloperToken } from '@shared/developer-token';
import { useActions, useApp, useHasWebPlayer, useSession, useSettings, useUi } from '@/app/stores';
import { HapticsSection } from '@/components/haptics/settings-section';
import { Button, Switch } from '@/components/ui/buttons';
import { Dialog } from '@/components/ui/dialog';
import { FilesSection } from './files-section';
import { PresenceStatusLine } from './presence-status';
import { Row, Section } from './section';
import { TokenForm, TokenSummary } from './token-form';

const DISCORD_PORTAL = 'https://discord.com/developers/applications';

export function SettingsDialog() {
  const close = useUi((state) => state.closeDialog);
  const appVersion = useSettings((state) => state.appVersion);
  return (
    <Dialog title="Settings" onClose={close} className="w-[36rem] max-w-[92vw]">
      <div className="flex flex-col gap-6">
        <FilesSection />
        <AppleMusicSection />
        <DiscordSection />
        <LyricsSection />
        <HapticsSection />
        <p className="text-center text-xs text-faint">Amethyst {appVersion}. Not made or endorsed by Apple or Discord.</p>
      </div>
    </Dialog>
  );
}

function AppleMusicSection() {
  const [openedAt] = useState(() => Date.now());
  const [isReplacing, setReplacing] = useState(false);
  const source = useSettings((state) => state.settings.developerToken.source);
  const token = useSettings((state) => state.developerToken);
  const drm = useSettings((state) => state.drm);
  const saveToken = useSettings((state) => state.saveToken);
  const { report: showProblem } = useApp();
  const report = token ? inspectDeveloperToken(token, openedAt, window.location.origin) : null;

  return (
    <Section title="Apple Music">
      <WebPlayerRow />
      <AccountRow />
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
      <Row title="Full songs">
        {drm.state === 'ready'
          ? `Widevine ${drm.version} is installed. Playing full songs also needs a subscription and a signed copy of the app.`
          : `Only previews can play: ${drm.reason}`}
      </Row>
    </Section>
  );
}

function WebPlayerRow() {
  const { report } = useApp();
  const isOn = useHasWebPlayer();
  const update = useSettings((state) => state.update);
  return (
    <Row
      title="Web player"
      control={
        <Switch
          label="Web player"
          isOn={isOn}
          onChange={(enabled) => void update({ webPlayer: { enabled } }).catch(report)}
        />
      }
    >
      Plays Apple Music with nothing but your subscription. You sign in and out on Apple’s own page. Turning this off hides
      it and stops its music, but keeps you signed in.
    </Row>
  );
}

function AccountRow() {
  const actions = useActions();
  const phase = useSession((state) => state.phase);
  const isSignedIn = useSession((state) => state.isSignedIn);
  const isSigningIn = useSession((state) => state.isSigningIn);
  const hasSubscription = useSession((state) => state.hasSubscription);
  const hasToken = useSettings((state) => state.developerToken !== null);

  // Without a token there is only the account on Apple's own page.
  if (!hasToken) return null;

  const control = isSignedIn ? (
    <Button onClick={() => void actions.signOut()}>Sign Out</Button>
  ) : (
    <Button variant="primary" disabled={phase !== 'ready' || isSigningIn} onClick={() => void actions.signIn()}>
      {isSigningIn ? 'Signing In…' : 'Sign In'}
    </Button>
  );
  return (
    <Row title="Account" control={control}>
      {!isSignedIn
        ? 'Sign in to play full songs and see your library. Apple’s own window opens for this.'
        : hasSubscription === false
          ? 'Signed in, but this account has no active subscription, so only previews play.'
          : 'Signed in.'}
    </Row>
  );
}

function DiscordSection() {
  const { report } = useApp();
  const discord = useSettings((state) => state.settings.discord);
  const presence = useSettings((state) => state.presence);
  const update = useSettings((state) => state.update);
  const reconnect = useSettings((state) => state.reconnectDiscord);
  const actions = useActions();
  const [draft, setDraft] = useState<string | null>(null);
  const fieldId = useId();
  const canReconnect = presence.state === 'waiting' || presence.state === 'rejected';

  const saveId = () => {
    if (draft !== null && draft !== discord.clientId) {
      update({ discord: { clientId: draft } }).catch(report);
    }
    setDraft(null);
  };

  return (
    <Section title="Discord">
      <Row
        title="Show what I’m listening to"
        control={
          <Switch
            label="Show what I’m listening to"
            isOn={discord.enabled}
            onChange={(enabled) => void update({ discord: { enabled } }).catch(report)}
          />
        }
      >
        <PresenceStatusLine />
      </Row>
      <div className="px-4 py-3">
        <label htmlFor={fieldId} className="font-medium">
          Application ID
        </label>
        <div className="mt-2 flex gap-2">
          <input
            id={fieldId}
            type="text"
            inputMode="numeric"
            spellCheck={false}
            autoComplete="off"
            placeholder="1234567890123456789"
            value={draft ?? discord.clientId}
            onChange={(event) => setDraft(event.target.value.replace(/\D/g, ''))}
            onBlur={saveId}
            onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
            className="h-8 min-w-0 flex-1 rounded-lg border border-line-strong bg-black/30 px-3 font-mono text-sm transition outline-none placeholder:text-faint/70 focus:border-accent focus:ring-3 focus:ring-accent/25"
          />
          {canReconnect && <Button onClick={() => void reconnect()}>Try Again</Button>}
          <Button onClick={() => actions.openExternal(DISCORD_PORTAL)}>Get an ID</Button>
        </div>
        {discord.clientIdSource === 'environment' && (
          <p className="mt-1.5 text-sm text-faint">Read from DISCORD_CLIENT_ID. An ID entered here is used instead.</p>
        )}
      </div>
    </Section>
  );
}

function LyricsSection() {
  const { report } = useApp();
  const useLrclib = useSettings((state) => state.settings.lyrics.useLrclib);
  const update = useSettings((state) => state.update);
  return (
    <Section title="Lyrics">
      <Row
        title="Look for lyrics on LRCLIB"
        control={
          <Switch
            label="Look for lyrics on LRCLIB"
            isOn={useLrclib}
            onChange={(isOn) => void update({ lyrics: { useLrclib: isOn } }).catch(report)}
          />
        }
      >
        Used when Apple has none. The song’s title, artist, album and length are sent to lrclib.net, a free community
        collection.
      </Row>
    </Section>
  );
}
