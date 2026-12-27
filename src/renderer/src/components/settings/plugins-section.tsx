import { SAFE_MODE_SWITCH, type InstalledPlugin } from '@shared/plugins';
import { FileArchive, FolderInput, FolderOpen, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useActions, useApp, usePlugins } from '@/app/stores';
import { PluginContent } from '@/components/plugins/plugin-content';
import { Button, Switch } from '@/components/ui/buttons';
import { Dialog } from '@/components/ui/dialog';
import { Row, Section } from './section';

const GUIDE = 'https://github.com/transsexualdoe/amethyst/blob/main/docs/plugins/README.md';

/** Plugins, which only run after a click through a warning. */
export function PluginsSection() {
  const { report } = useApp();
  const actions = useActions();
  const isAllowed = usePlugins((state) => state.isAllowed);
  const isSafeMode = usePlugins((state) => state.isSafeMode);
  const plugins = usePlugins((state) => state.plugins);
  const unreadable = usePlugins((state) => state.unreadable);
  const allow = usePlugins((state) => state.allow);
  const reload = usePlugins((state) => state.reload);
  const openFolder = usePlugins((state) => state.openFolder);
  const [isWarning, setWarning] = useState(false);

  return (
    <Section title="Plugins">
      <Row
        title="Use plugins"
        control={
          <Switch
            label="Use plugins"
            isOn={isAllowed}
            onChange={(isOn) => (isOn ? setWarning(true) : void allow(false).catch(report))}
          />
        }
      >
        Add features made by other people, or by yourself.
        <p className="text-warn">In development. A plugin can break your copy of Amethyst.</p>
        {isSafeMode && <p role="status">Amethyst was started in safe mode, so no plugin runs until the next start.</p>}
      </Row>
      {isWarning && (
        <Warning
          onCancel={() => setWarning(false)}
          onContinue={() => {
            setWarning(false);
            void allow(true).catch(report);
          }}
        />
      )}
      {isAllowed && (
        <>
          <Row
            title="Import a plugin"
            control={
              <div className="flex shrink-0 gap-2">
                <Button icon={FolderInput} onClick={() => void actions.importPlugin('folder')}>
                  Folder…
                </Button>
                <Button icon={FileArchive} onClick={() => void actions.importPlugin('zip')}>
                  Zip File…
                </Button>
              </div>
            }
          >
            From a download, or one you made. To update a plugin, import the new version.
          </Row>
          {plugins.map((plugin) => (
            <PluginRow key={plugin.manifest.id} plugin={plugin} />
          ))}
          {unreadable.map(({ folder, problem }) => (
            <Row key={folder} title={folder}>
              <p className="text-danger">{problem}</p>
            </Row>
          ))}
          <Row
            title="Plugins folder"
            control={
              <div className="flex shrink-0 gap-2">
                <Button icon={RefreshCw} onClick={() => void reload().catch(report)}>
                  Reload
                </Button>
                <Button icon={FolderOpen} onClick={() => void openFolder().catch(report)}>
                  Open
                </Button>
              </div>
            }
          >
            Reload after you changed a plugin.{' '}
            <button type="button" className="text-accent-ink hover:underline" onClick={() => actions.openExternal(GUIDE)}>
              How to make one
            </button>
          </Row>
        </>
      )}
    </Section>
  );
}

function PluginRow({ plugin: { manifest, isOn, problem } }: { plugin: InstalledPlugin }) {
  const { report } = useApp();
  const actions = useActions();
  const { id, name, version, author, description } = manifest;
  const turn = usePlugins((state) => state.turn);
  const failure = usePlugins((state) => state.failures[id]) ?? problem;
  const options = usePlugins((state) => state.settings[id]);
  const [isOpen, setOpen] = useState(false);

  return (
    <Row
      title={name}
      control={
        <div className="flex shrink-0 items-center gap-2">
          {options && (
            <Button aria-label={`Options of ${name}`} onClick={() => setOpen(true)}>
              Options
            </Button>
          )}
          <Button aria-label={`Remove ${name}`} onClick={() => void actions.removePlugin(manifest)}>
            Remove
          </Button>
          <span className="ml-1 flex">
            <Switch label={name} isOn={isOn} onChange={(next) => void turn(id, next).catch(report)} />
          </span>
        </div>
      }
    >
      <p className="text-faint">
        {version} by {author}
      </p>
      <p className="select-text">{description}</p>
      {failure && <p className="text-danger select-text">{failure}</p>}
      {isOpen && options && (
        <Dialog title={name} onClose={() => setOpen(false)} className="w-[32rem] max-w-[90vw]">
          <PluginContent render={options} />
        </Dialog>
      )}
    </Row>
  );
}

function Warning({ onCancel, onContinue }: { onCancel: () => void; onContinue: () => void }) {
  return (
    <Dialog title="Plugins can break Amethyst" onClose={onCancel} className="w-[28rem]">
      <div className="flex flex-col gap-3 text-sm text-dim">
        <p>
          <strong className="font-semibold text-warn">Plugins are still in development.</strong> A plugin can break your
          copy of Amethyst, so that you have to install it again. A plugin made for this version may stop working with the
          next one.
        </p>
        <p>
          Nobody checks plugins. One that is on can do whatever Amethyst can, such as change your playlists and settings,
          use your Apple Music connection or control connected devices. Only use plugins from people you trust.
        </p>
        <p>
          If Amethyst no longer works, start it with <code className="font-mono text-ink">--{SAFE_MODE_SWITCH}</code>. No
          plugin runs then, and you can remove the one to blame.
        </p>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button data-autofocus onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="danger" onClick={onContinue}>
          Use Plugins Anyway
        </Button>
      </div>
    </Dialog>
  );
}
