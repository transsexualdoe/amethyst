import { X } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef } from 'react';
import { StopDevices } from '@/components/haptics/stop-devices';
import { IconButton } from './buttons';
import { ToastsInDialog } from './toasts';

interface DialogProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}

/**
 * A window above the page. The browser keeps the focus inside and handles
 * Escape. The focus starts on the element marked with `data-autofocus`.
 */
export function Dialog({ title, onClose, children, className = 'w-[26rem]' }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const toasts = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // Otherwise the browser would choose the first button, which closes the dialog.
    dialog?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    // Only what opens after the dialog lies above it.
    const messages = toasts.current;
    messages?.showPopover();
    return () => {
      messages?.hidePopover();
      dialog?.close();
    };
  }, []);

  const closeFromOutside = () => {
    // Fields save what was typed when they lose the focus, which closing alone does not do.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    onClose();
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        // React also passes on Escape from a second dialog opened inside this one.
        if (event.target !== ref.current) return;
        event.preventDefault();
        onClose();
      }}
      // Only the backdrop belongs to the dialog itself; its contents fill the rest.
      onPointerDown={(event) => event.target === ref.current && closeFromOutside()}
      className={`glass-raised max-h-[88vh] phone:w-[calc(100vw-1.5rem)] phone:max-w-lg animate-pop overflow-hidden rounded-2xl p-0 text-base text-ink outline-none ${className}`}
    >
      <div className="flex max-h-[88vh] flex-col">
        <header className="flex items-center justify-between gap-4 px-5 pt-4 pb-2">
          <h2 id={titleId} className="text-lg font-semibold">
            {title}
          </h2>
          <div className="flex items-center gap-2">
            {/* Everything outside an open dialog is out of reach. */}
            <StopDevices />
            <IconButton icon={X} label="Close" onClick={onClose} className="-mr-1.5" />
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-1 pb-5">{children}</div>
      </div>
      <ToastsInDialog ref={toasts} />
    </dialog>
  );
}
