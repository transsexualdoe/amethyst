import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { MenuItem } from '@/stores/ui';

/** A menu from the bottom of the screen, where a thumb reaches it. Submenus take its place. */
export function MenuSheet({ items, onClose }: { items: MenuItem[]; onClose: () => void }) {
  const [submenu, setSubmenu] = useState<Extract<MenuItem, { type: 'submenu' }> | null>(null);
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => sheet.current?.focus(), [submenu]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <button type="button" tabIndex={-1} aria-label="Close the menu" onClick={onClose} className="absolute inset-0 animate-fade bg-black/55" />
      <div
        ref={sheet}
        role="menu"
        tabIndex={-1}
        aria-label={submenu?.label}
        onContextMenu={(event) => event.preventDefault()}
        className="relative max-h-[75vh] animate-sheet overflow-y-auto overscroll-contain rounded-t-3xl border-t border-line-strong bg-raised px-2 pt-2 pb-[calc(var(--inset-bottom)+8px)] outline-none"
      >
        <span aria-hidden className="mx-auto mb-2 block h-1 w-10 rounded-full bg-white/20" />
        {submenu && (
          <button
            type="button"
            role="menuitem"
            onClick={() => setSubmenu(null)}
            className="flex min-h-12 w-full items-center gap-2 rounded-xl px-2 text-left font-semibold active:bg-fill"
          >
            <ChevronLeft size={20} aria-hidden />
            {submenu.label}
          </button>
        )}
        {(submenu?.items ?? items).map((item, index) =>
          item.type === 'separator' ? (
            // Menus never change while they are open, so positions are stable.
            <hr key={index} className="mx-3 my-1 border-line" />
          ) : (
            <button
              key={index}
              type="button"
              role="menuitem"
              aria-haspopup={item.type === 'submenu' ? 'menu' : undefined}
              disabled={item.type === 'action' && item.isDisabled}
              onClick={() => {
                if (item.type === 'submenu') return setSubmenu(item);
                onClose();
                item.run();
              }}
              className={`flex min-h-12 w-full items-center justify-between gap-6 rounded-xl px-4 text-left active:bg-fill disabled:opacity-40 ${
                item.type === 'action' && item.isDangerous ? 'text-danger' : ''
              }`}
            >
              <span className="truncate">{item.label}</span>
              {item.type === 'submenu' && <ChevronRight size={18} aria-hidden className="text-faint" />}
            </button>
          ),
        )}
      </div>
    </div>
  );
}
