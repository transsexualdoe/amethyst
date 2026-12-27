import { type KeyboardEvent, useId, useState } from 'react';
import { usePlugins, useUi } from '@/app/stores';
import { Dialog } from '@/components/ui/dialog';
import type { PluginCommand } from '@/plugins/store';

/** All commands of plugins, to be found by typing. */
export function CommandDialog() {
  const close = useUi((state) => state.closeDialog);
  const commands = usePlugins((state) => state.commands);
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState(0);
  const listId = useId();
  const words = text.toLowerCase().split(/\s+/);
  const found = commands.filter(({ name, plugin }) => words.every((word) => `${plugin} ${name}`.toLowerCase().includes(word)));
  const active = Math.min(chosen, found.length - 1);

  const run = (command: PluginCommand | undefined) => {
    if (!command) return;
    // First, as the command may open something itself.
    close();
    command.run();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && found.length > 0) setChosen((active + step + found.length) % found.length);
    else if (event.key === 'Enter') run(found[active]);
    else return;
    event.preventDefault();
  };

  return (
    <Dialog title="Plugin Commands" onClose={close} className="w-[32rem] max-w-[90vw]">
      <input
        data-autofocus
        type="text"
        role="combobox"
        aria-label="Command"
        aria-expanded
        aria-controls={listId}
        aria-activedescendant={found.length > 0 ? `${listId}-${active}` : undefined}
        placeholder="Type a command"
        spellCheck={false}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setChosen(0);
        }}
        onKeyDown={onKeyDown}
        className="h-9 w-full rounded-lg border border-line-strong bg-black/30 px-3 transition outline-none placeholder:text-faint focus:border-accent focus:ring-3 focus:ring-accent/25"
      />
      <div id={listId} role="listbox" aria-label="Commands" className="mt-2 flex flex-col">
        {found.map((command, index) => (
          <button
            key={command.key}
            id={`${listId}-${index}`}
            type="button"
            role="option"
            aria-selected={index === active}
            tabIndex={-1}
            onClick={() => run(command)}
            onPointerMove={() => setChosen(index)}
            className={`flex items-center gap-3 rounded-lg px-3 py-2 text-left ${index === active ? 'bg-accent/22' : ''}`}
          >
            <span className="min-w-0 flex-1 truncate">
              <span className="text-faint">{command.plugin}: </span>
              {command.name}
            </span>
            {command.hotkey && <kbd className="text-xs text-faint">{command.hotkey}</kbd>}
          </button>
        ))}
      </div>
      {found.length === 0 && (
        <p className="px-3 py-2 text-dim">
          {commands.length === 0 ? 'No plugin that is on has any commands.' : 'No command matches.'}
        </p>
      )}
    </Dialog>
  );
}
