import { FileInput, FolderPlus, RefreshCw } from 'lucide-react';
import { useActions, useApp, useDevice, useFiles, useLibrary, useSettings } from '@/app/stores';
import { Button, Switch } from '@/components/ui/buttons';
import { formatCount } from '@/lib/format';
import { Row, Section } from './section';

/** Where Android keeps the listener's files. Nobody else needs to know. */
const PHONE_MEMORY = '/storage/emulated/0/';

/** The folders with the listener's own music files. */
export function FilesSection() {
  const actions = useActions();
  const device = useDevice();
  const { report } = useApp();
  const folders = useFiles((state) => state.folders);
  const scan = useFiles((state) => state.scan);
  const rescan = useFiles((state) => state.rescan);
  const removeFolder = useFiles((state) => state.removeFolder);
  const lookingUp = useFiles((state) => state.lookingUp);
  const isLookupOn = useSettings((state) => state.settings.files.lookUp);
  const update = useSettings((state) => state.update);
  const library = useFiles((state) => state.library);
  const forgetLibrary = useFiles((state) => state.forgetLibrary);
  const count = useLibrary((state) => state.songs.filter((song) => song.source === 'file').length);

  return (
    <Section title="Your Music Files">
      <Row
        title={`Folders on this ${device}`}
        isWide
        control={
          <div className="flex shrink-0 gap-2">
            {folders.length > 0 && (
              <Button icon={RefreshCw} disabled={scan !== null} onClick={() => void rescan().catch(report)}>
                Look Again
              </Button>
            )}
            <Button icon={FolderPlus} onClick={() => void actions.addMusicFolder()}>
              Add a Folder…
            </Button>
          </div>
        }
      >
        <span role="status">
          {scan
            ? scan.total > 0
              ? `Reading ${scan.done} of ${formatCount(scan.total, 'song')}…`
              : 'Looking for songs…'
            : folders.length > 0
              ? `${formatCount(count, 'song')}. New ones are found when Amethyst starts.`
              : 'MP3, M4A, AAC, FLAC, Ogg, Opus and WAV files. They are never moved or changed.'}
        </span>
      </Row>
      {folders.map(({ path, isMissing }) => (
        <div key={path} className="flex items-center justify-between gap-6 px-4 py-2.5">
          <div className="min-w-0">
            <p className="truncate select-text" title={path}>
              {device === 'phone' ? path.replace(PHONE_MEMORY, '') : path}
            </p>
            {isMissing && <p className="text-sm text-danger">This folder cannot be found right now.</p>}
          </div>
          <Button aria-label={`Remove ${path}`} onClick={() => void removeFolder(path).catch(report)}>
            Remove
          </Button>
        </div>
      ))}
      {device === 'PC' && <Row
        title="iTunes library"
        control={
          <div className="flex shrink-0 gap-2">
            {library && <Button onClick={() => void forgetLibrary().catch(report)}>Remove</Button>}
            <Button icon={FileInput} onClick={() => void actions.chooseItunesLibrary()}>
              {library ? 'Replace…' : 'Choose a File…'}
            </Button>
          </div>
        }
      >
        {library
          ? `${formatCount(library.matched, 'song')} in your folders got their dates and details from “${library.name}”.`
          : 'Gives your songs the dates you added them in iTunes. In iTunes, choose File › Library › Export Library.'}
      </Row>}
      <Row
        title="Look up missing details"
        control={
          <Switch
            label="Look up missing details"
            isOn={isLookupOn}
            onChange={(lookUp) => void update({ files: { lookUp } }).catch(report)}
          />
        }
      >
        Fills in missing artists, albums and covers. For this, what is known of a song (title, artist, album, file name or
        SoundCloud number) is sent to Apple, SoundCloud and MusicBrainz. Your files stay as they are.
        {lookingUp > 0 && <p role="status">{formatCount(lookingUp, 'song')} left to look up.</p>}
      </Row>
    </Section>
  );
}
