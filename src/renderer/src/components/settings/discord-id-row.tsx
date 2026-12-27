import type { DiscordIdSource } from '@shared/settings';
import { useId, useState } from 'react';
import { useActions, useApp, useSettings } from '@/app/stores';
import { Button } from '@/components/ui/buttons';
import { Dialog } from '@/components/ui/dialog';
import { Row } from './section';

const DISCORD_PORTAL = 'https://discord.com/developers/applications';

const EXPLANATIONS: Record<DiscordIdSource, string> = {
  'built-in': 'Built into Amethyst. There is nothing to set up.',
  environment: 'Read from DISCORD_CLIENT_ID.',
  saved: 'Your own ID, used instead of Amethyst’s.',
};

/** Shows the Discord application ID. Changing it takes a click through a warning, as hardly anyone has to. */
export function DiscordIdRow() {
  const { report } = useApp();
  const { clientId, clientIdSource } = useSettings((state) => state.settings.discord);
  const update = useSettings((state) => state.update);
  const [step, setStep] = useState<'show' | 'warn' | 'edit'>('show');

  const save = (id: string) => void update({ discord: { clientId: id } }).catch(report);

  if (step === 'edit') return <IdField current={clientId} onSave={save} onDone={() => setStep('show')} />;
  return (
    <>
      <Row
        title="Application ID"
        control={
          <div className="flex gap-2">
            {clientIdSource === 'saved' && <Button onClick={() => save('')}>Use Amethyst’s</Button>}
            <Button onClick={() => setStep('warn')}>Change…</Button>
          </div>
        }
      >
        <p className="font-mono select-text">{clientId}</p>
        <p className="text-faint">{EXPLANATIONS[clientIdSource]}</p>
      </Row>
      {step === 'warn' && <Warning onCancel={() => setStep('show')} onContinue={() => setStep('edit')} />}
    </>
  );
}

function Warning({ onCancel, onContinue }: { onCancel: () => void; onContinue: () => void }) {
  return (
    <Dialog title="Change the application ID?" onClose={onCancel}>
      <div className="flex flex-col gap-3 text-sm text-dim">
        <p>Amethyst already has a working ID. With a wrong one, Discord stops showing what you listen to.</p>
        <p>
          Only change it if you made your own application at Discord. Friends then see its name after “Listening to”
          instead of Amethyst.
        </p>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button data-autofocus onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="danger" onClick={onContinue}>
          Change Anyway
        </Button>
      </div>
    </Dialog>
  );
}

interface IdFieldProps {
  current: string;
  onSave: (id: string) => void;
  onDone: () => void;
}

/** Saves when the focus leaves the field, and closes on Enter. */
function IdField({ current, onSave, onDone }: IdFieldProps) {
  const actions = useActions();
  const [draft, setDraft] = useState(current);
  const fieldId = useId();
  return (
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
          // eslint-disable-next-line jsx-a11y/no-autofocus -- the listener just asked for this field
          autoFocus
          value={draft}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setDraft(event.target.value.replace(/\D/g, ''))}
          onBlur={() => draft !== current && onSave(draft)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.currentTarget.blur();
            onDone();
          }}
          className="h-8 min-w-0 flex-1 rounded-lg border border-line-strong bg-black/30 px-3 font-mono text-sm transition outline-none focus:border-accent focus:ring-3 focus:ring-accent/25"
        />
        <Button onClick={() => actions.openExternal(DISCORD_PORTAL)}>Get an ID</Button>
      </div>
      <p className="mt-1.5 text-sm text-faint">Leave it empty to use Amethyst’s own.</p>
    </div>
  );
}
