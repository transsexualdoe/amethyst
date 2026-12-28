import { ChevronRight } from 'lucide-react';
import { type KeyboardEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useIsPhone, useUi } from '@/app/stores';
import { MenuSheet } from '@/components/phone/menu-sheet';
import type { MenuItem } from '@/stores/ui';

const EDGE = 8;

/** Shows the menu that was opened last, from wherever in the app that was. */
export function ContextMenu() {
  return useIsPhone() ? <PhoneMenu /> : <PopupMenu />;
}

function PhoneMenu() {
  const menu = useUi((state) => state.menu);
  const close = useUi((state) => state.closeMenu);
  return menu && <MenuSheet items={menu.items} onClose={close} />;
}

function PopupMenu() {
  const menu = useUi((state) => state.menu);
  const close = useUi((state) => state.closeMenu);

  useEffect(() => {
    if (!menu) return;
    const previousFocus = document.activeElement;
    const closeOutside = (event: Event) => {
      if (!(event.target instanceof Element && event.target.closest('[role="menu"]'))) close();
    };
    window.addEventListener('pointerdown', closeOutside, true);
    window.addEventListener('wheel', closeOutside, { capture: true, passive: true });
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('pointerdown', closeOutside, true);
      window.removeEventListener('wheel', closeOutside, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
      if (previousFocus instanceof HTMLElement && document.activeElement === document.body) previousFocus.focus();
    };
  }, [menu, close]);

  if (!menu) return null;
  return <MenuPanel key={`${menu.x},${menu.y}`} items={menu.items} anchor={{ x: menu.x, y: menu.y }} onClose={close} />;
}

interface MenuPanelProps {
  items: MenuItem[];
  anchor: { x: number; y: number; flipX?: number };
  onClose: () => void;
  /** Set for submenus: closes only this level. */
  onBack?: () => void;
}

function MenuPanel({ items, anchor, onClose, onBack }: MenuPanelProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: anchor.x, top: anchor.y });
  const [submenu, setSubmenu] = useState<{ index: number; x: number; y: number; flipX: number } | null>(null);

  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel) return;
    const { width, height } = panel.getBoundingClientRect();
    const fitsRight = anchor.x + width + EDGE <= window.innerWidth;
    const left = fitsRight ? anchor.x : (anchor.flipX ?? anchor.x) - width;
    const top = Math.min(anchor.y, window.innerHeight - height - EDGE);
    setPosition({ left: Math.max(left, EDGE), top: Math.max(top, EDGE) });
    panel.focus();
  }, [anchor.x, anchor.y, anchor.flipX]);

  const buttons = () => [...(ref.current?.querySelectorAll<HTMLButtonElement>(':scope > button:not(:disabled)') ?? [])];

  const openSubmenu = (index: number, button: HTMLElement) => {
    const box = button.getBoundingClientRect();
    setSubmenu({ index, x: box.right - 2, y: box.top - 5, flipX: box.left + 2 });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const list = buttons();
    const current = list.indexOf(document.activeElement as HTMLButtonElement);
    const moves: Record<string, () => void> = {
      ArrowDown: () => list[(current + 1) % list.length]?.focus(),
      ArrowUp: () => list.at(current <= 0 ? -1 : current - 1)?.focus(),
      Home: () => list[0]?.focus(),
      End: () => list.at(-1)?.focus(),
      ArrowRight: () => list[current]?.ariaHasPopup && list[current].click(),
      ArrowLeft: () => onBack?.(),
      Escape: () => (onBack ?? onClose)(),
      Tab: onClose,
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    event.stopPropagation();
    move();
  };

  const nested = submenu ? items[submenu.index] : undefined;

  return (
    <>
      <div
        ref={ref}
        role="menu"
        tabIndex={-1}
        onKeyDown={onKeyDown}
        onContextMenu={(event) => event.preventDefault()}
        className="glass-raised fixed z-50 max-h-[calc(100vh-16px)] min-w-52 max-w-80 origin-top-left animate-pop overflow-y-auto rounded-xl p-1.5 outline-none"
        style={position}
      >
        {items.map((item, index) =>
          item.type === 'separator' ? (
            // Menus never change while they are open, so positions are stable.
            <hr key={index} className="mx-2 my-1.5 border-line" />
          ) : (
            <button
              key={index}
              type="button"
              role="menuitem"
              aria-haspopup={item.type === 'submenu' ? 'menu' : undefined}
              aria-expanded={item.type === 'submenu' ? submenu?.index === index : undefined}
              disabled={item.type === 'action' && item.isDisabled}
              onPointerEnter={(event) => {
                event.currentTarget.focus();
                if (item.type === 'submenu') openSubmenu(index, event.currentTarget);
                else setSubmenu(null);
              }}
              onClick={(event) => {
                if (item.type === 'submenu') {
                  openSubmenu(index, event.currentTarget);
                  return;
                }
                onClose();
                item.run();
              }}
              className={`flex w-full items-center justify-between gap-6 rounded-md px-2.5 py-1 text-left outline-none focus:bg-accent focus:text-white disabled:opacity-40 aria-expanded:bg-fill-strong ${
                item.type === 'action' && item.isDangerous ? 'text-danger' : ''
              }`}
            >
              <span className="truncate">{item.label}</span>
              {item.type === 'submenu' && <ChevronRight size={14} aria-hidden />}
            </button>
          ),
        )}
      </div>
      {submenu && nested?.type === 'submenu' && (
        <MenuPanel
          key={submenu.index}
          items={nested.items}
          anchor={submenu}
          onClose={onClose}
          onBack={() => {
            ref.current?.querySelector<HTMLButtonElement>(':scope > [aria-expanded="true"]')?.focus();
            setSubmenu(null);
          }}
        />
      )}
    </>
  );
}
