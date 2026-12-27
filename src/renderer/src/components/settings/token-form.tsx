import { type FormEvent, useId, useState } from 'react';
import { cleanDeveloperToken, inspectDeveloperToken, type TokenReport, type TokenStatus } from '@shared/developer-token';
import { useSettings } from '@/app/stores';
import { Button } from '@/components/ui/buttons';

const TONES: Partial<Record<TokenStatus, string>> = { valid: 'text-good', expiring: 'text-warn' };

/** A field for the Apple developer token that checks it while it is typed. */
export function TokenForm({ submitLabel = 'Save and Connect' }: { submitLabel?: string }) {
  const saveToken = useSettings((state) => state.saveToken);
  const [openedAt] = useState(() => Date.now());
  const [text, setText] = useState('');
  const [isSaving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const fieldId = useId();
  const reportId = useId();

  const token = cleanDeveloperToken(text);
  const report = token ? inspectDeveloperToken(token, openedAt, window.location.origin) : null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!report?.usable) return;
    setSaving(true);
    setProblem(null);
    try {
      await saveToken(token);
      setText('');
    } catch {
      setProblem('The token could not be saved on this PC. Check that the disk is not full, then try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-2">
      <label htmlFor={fieldId} className="font-medium">
        Apple developer token
      </label>
      <textarea
        id={fieldId}
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="eyJhbGciOiJFUzI1NiIs…"
        rows={3}
        spellCheck={false}
        autoComplete="off"
        aria-describedby={reportId}
        aria-invalid={report !== null && !report.usable}
        className="w-full resize-none rounded-lg border border-line-strong bg-black/30 px-3 py-2 font-mono text-sm break-all transition outline-none placeholder:text-faint/70 focus:border-accent focus:ring-3 focus:ring-accent/25"
      />
      <div className="flex min-h-8 items-start justify-between gap-4">
        <div id={reportId} aria-live="polite" className="min-w-0 pt-1 text-sm">
          {problem ? <p className="text-danger">{problem}</p> : report && <TokenSummary report={report} />}
        </div>
        <Button type="submit" variant="primary" disabled={!report?.usable || isSaving}>
          {isSaving ? 'Connecting…' : submitLabel}
        </Button>
      </div>
    </form>
  );
}

export function TokenSummary({ report }: { report: TokenReport }) {
  const { status, message, teamId, keyId } = report;
  return (
    <>
      <p className={TONES[status] ?? 'text-danger'}>{message}</p>
      {teamId && keyId && (
        <p className="text-faint">
          Team {teamId}, key {keyId}
        </p>
      )}
    </>
  );
}
