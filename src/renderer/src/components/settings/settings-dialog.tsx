import { useActions, useApp, useHasWebPlayer, useIsPhone, useSession, useSettings, useUi } from '@/app/stores';
import { Button, Switch } from '@/components/ui/buttons';
import { Dialog } from '@/components/ui/dialog';
import { AdvancedSettings } from './advanced-section';
import { DisplaySection } from './display-section';
import { FilesSection } from './files-section';
import { PhoneSection } from './phone-section';
import { PresenceStatusLine } from './presence-status';
import { Row, Section } from './section';

export function SettingsDialog() {
  const close = useUi((state) => state.closeDialog);
  const appVersion = useSettings((state) => state.appVersion);
  // A message about something in there opens it.
  const isAdvanced = useUi((state) => state.dialog?.type === 'settings' && state.dialog.isAdvanced === true);
  const isPhone = useIsPhone();
  return (
    <Dialog title="Settings" onClose={close} className="w-[36rem] max-w-[92vw]">
      <div className="flex flex-col gap-6">
        {!isPhone && <DisplaySection />}
        <FilesSection />
        {!isPhone && (
          <>
            <PhoneSection />
            <AppleMusicSection />
            <DiscordSection />
          </>
        )}
        <LyricsSection />
        {!isPhone && <AdvancedSettings isOpenAtFirst={isAdvanced} />}
        <p className="text-center text-xs text-faint">
          Amethyst {appVersion}. Not made or endorsed by Apple{isPhone ? '' : ' or Discord'}.
        </p>
      </div>
    </Dialog>
  );
}

function AppleMusicSection() {
  return (
    <Section title="Apple Music">
      <WebPlayerRow />
      <AccountRow />
    </Section>
  );
}

function WebPlayerRow() {
  const { report } = useApp();
  const isOn = useHasWebPlayer();
  const update = useSettings((state) => state.update);
  return (
    <Row
      title="Apple Music"
      control={
        <Switch
          label="Show Apple Music"
          isOn={isOn}
          onChange={(enabled) => void update({ webPlayer: { enabled } }).catch(report)}
        />
      }
    >
      Listen with your subscription. You sign in and out on Apple’s own page. Turning this off hides it and stops its
      music, but keeps you signed in.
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
  const canReconnect = presence.state === 'waiting' || presence.state === 'rejected';

  return (
    <Section title="Discord">
      <Row
        title="Show what I’m listening to"
        control={
          <div className="flex items-center gap-3">
            {canReconnect && <Button onClick={() => void reconnect()}>Try Again</Button>}
            <Switch
              label="Show what I’m listening to"
              isOn={discord.enabled}
              onChange={(enabled) => void update({ discord: { enabled } }).catch(report)}
            />
          </div>
        }
      >
        <PresenceStatusLine />
      </Row>
    </Section>
  );
}

function LyricsSection() {
  const { report } = useApp();
  const useLrclib = useSettings((state) => state.settings.lyrics.useLrclib);
  const update = useSettings((state) => state.update);
  const isPhone = useIsPhone();
  return (
    <Section title="Lyrics">
      <Row
        title="Find more lyrics online"
        control={
          <Switch
            label="Find more lyrics online"
            isOn={useLrclib}
            onChange={(isOn) => void update({ lyrics: { useLrclib: isOn } }).catch(report)}
          />
        }
      >
        {isPhone ? '' : 'Used when Apple has none. '}The song’s title, artist, album and length are sent to lrclib.net, a free community
        collection.
      </Row>
    </Section>
  );
}
