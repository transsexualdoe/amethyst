import { CircleAlert, X } from 'lucide-react';
import type { Ref } from 'react';
import { useUi } from '@/app/stores';
import { Button, IconButton } from './buttons';

const PLACE = 'pointer-events-none fixed inset-x-0 bottom-5 phone:bottom-[calc(var(--inset-bottom)+9rem)] phone:px-3 flex flex-col items-center gap-2 px-6';

/** Short messages at the bottom of the window. An open dialog shows them itself. */
export function Toasts() {
  const hasDialog = useUi((state) => state.dialog !== null);
  if (hasDialog) return null;
  return (
    <div aria-live="polite" className={`${PLACE} z-40`}>
      <ToastList />
    </div>
  );
}

/**
 * The same messages for use inside a dialog, which covers everything outside
 * it. As a popover, which the dialog has to open, they are not cut off at its
 * edges.
 */
export function ToastsInDialog({ ref }: { ref: Ref<HTMLDivElement> }) {
  return (
    <div
      ref={ref}
      popover="manual"
      aria-live="polite"
      className={`${PLACE} top-auto h-auto w-auto overflow-visible bg-transparent text-inherit`}
    >
      <ToastList />
    </div>
  );
}

function ToastList() {
  const toasts = useUi((state) => state.toasts);
  const dismiss = useUi((state) => state.dismissToast);
  return (
    <>
      {toasts.map(({ id, text, tone, action }) => (
        <div
          key={id}
          className="glass-raised pointer-events-auto flex max-w-xl animate-rise items-center gap-2.5 rounded-xl py-1.5 pr-1.5 pl-4"
        >
          {tone === 'problem' && <CircleAlert size={16} className="shrink-0 text-warn" aria-hidden />}
          <p className="py-1 leading-snug">{text}</p>
          {action && (
            <Button
              variant="plain"
              onClick={() => {
                dismiss(id);
                action.run();
              }}
              className="-my-1 px-2.5"
            >
              {action.label}
            </Button>
          )}
          <IconButton icon={X} label="Dismiss" size={14} onClick={() => dismiss(id)} />
        </div>
      ))}
    </>
  );
}
