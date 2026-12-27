const { Plugin, Notice, Setting } = require('amethyst');

const DEFAULTS = { writesEverySong: true, limit: '100', entries: [] };

module.exports = class ListeningJournal extends Plugin {
  async onload() {
    // What was saved last time, on top of the defaults.
    this.data = { ...DEFAULTS, ...(await this.loadData()) };

    // A page in the sidebar.
    this.addPage({ id: 'journal', name: 'Journal', render: (element) => this.showJournal(element) });

    // A command, in the list that opens with Ctrl + P and on a key.
    this.addCommand({
      id: 'open',
      name: 'Open the journal',
      hotkey: 'Ctrl+Shift+J',
      run: () => this.openPage('journal'),
    });

    // An entry in the menu of songs.
    this.addSongMenuItem({
      name: 'Write in Journal',
      run: async (songs) => {
        for (const song of songs) await this.write(song);
        new Notice(`${songs.length} written in your journal`);
      },
    });

    // The Options button in Settings.
    this.addSettings((element) => this.showSettings(element));

    // Hears about every new song.
    this.on('song-change', async (song) => {
      if (song && this.data.writesEverySong) await this.write(song);
    });
  }

  async write({ title, artist }) {
    const entry = { title, artist, at: new Date().toISOString() };
    this.data.entries = [entry, ...this.data.entries].slice(0, Number(this.data.limit));
    this.refresh?.();
    await this.saveData(this.data);
  }

  showJournal(element) {
    const list = document.createElement('ul');
    list.className = 'listening-journal';
    this.refresh = () => {
      const rows = this.data.entries.map(({ title, artist, at }) => {
        const row = document.createElement('li');
        const time = document.createElement('time');
        time.textContent = new Date(at).toLocaleString();
        // `append` with text is safe. Never put titles into `innerHTML`.
        row.append(`${title}, ${artist}`, time);
        return row;
      });
      list.replaceChildren(...(rows.length > 0 ? rows : ['Nothing yet. Play a song.']));
    };
    this.refresh();
    element.append(list);
    // Called when the page is left.
    return () => {
      this.refresh = undefined;
    };
  }

  showSettings(element) {
    const change = async (patch) => {
      Object.assign(this.data, patch);
      await this.saveData(this.data);
    };
    new Setting(element)
      .setName('Write down every song')
      .setDescription('Otherwise only songs you choose with a right-click.')
      .addToggle({ value: this.data.writesEverySong, onChange: (writesEverySong) => change({ writesEverySong }) });
    new Setting(element).setName('Songs to keep').addDropdown({
      value: this.data.limit,
      choices: { 100: '100', 1000: '1,000', 10000: '10,000' },
      onChange: (limit) => change({ limit }),
    });
    new Setting(element).setName('Empty the journal').addButton({
      text: 'Empty',
      onClick: async () => {
        await change({ entries: [] });
        new Notice('Your journal is empty');
      },
    });
  }
};
