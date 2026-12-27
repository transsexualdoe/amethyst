import { CircleAlert, X } from 'lucide-react';
import { useUi } from '@/app/stores';
import { Button, IconButton } from './buttons';

export function Toasts() {
  const toasts = useUi((state) => state.toasts);
  const dismiss = useUi((state) => state.dismissToast);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex flex-col items-center gap-2 px-6"
    >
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
    </div>
  );
}
