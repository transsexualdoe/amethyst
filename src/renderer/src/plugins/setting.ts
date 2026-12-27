type Api = typeof import('amethyst');

/** Builds the `Setting` class. What it calls is guarded, so that errors are shown rather than lost. */
export function createSetting(guard: <Args extends unknown[]>(run: (...args: Args) => unknown) => (...args: Args) => void): Api['Setting'] {
  return class Setting {
    readonly #texts: HTMLElement;
    readonly #controls: HTMLElement;
    #name = '';

    constructor(parent: HTMLElement) {
      this.#texts = make('div', 'plugin-setting-texts');
      this.#controls = make('div', 'plugin-setting-controls');
      const row = make('div', 'plugin-setting');
      row.append(this.#texts, this.#controls);
      parent.append(row);
    }

    setName(name: string): this {
      this.#name = name;
      this.#texts.prepend(make('div', 'plugin-setting-name', name));
      return this;
    }

    setDescription(text: string): this {
      this.#texts.append(make('div', 'plugin-setting-description', text));
      return this;
    }

    addToggle({ value, onChange }: { value: boolean; onChange: (value: boolean) => unknown }): this {
      const input = this.#add(make('input', 'plugin-toggle'));
      input.type = 'checkbox';
      input.setAttribute('role', 'switch');
      input.checked = value;
      const changed = guard(onChange);
      input.addEventListener('change', () => changed(input.checked));
      return this;
    }

    addText(options: { value: string; placeholder?: string; onChange: (value: string) => unknown }): this {
      const input = this.#add(make('input'));
      input.type = 'text';
      input.value = options.value;
      input.placeholder = options.placeholder ?? '';
      const changed = guard(options.onChange);
      input.addEventListener('change', () => changed(input.value));
      return this;
    }

    addDropdown(options: { value: string; choices: Record<string, string>; onChange: (value: string) => unknown }): this {
      const select = this.#add(make('select'));
      for (const [value, text] of Object.entries(options.choices)) select.add(new Option(text, value));
      select.value = options.value;
      const changed = guard(options.onChange);
      select.addEventListener('change', () => changed(select.value));
      return this;
    }

    addButton({ text, onClick }: { text: string; onClick: () => unknown }): this {
      const button = make('button', '', text);
      button.type = 'button';
      const clicked = guard(onClick);
      button.addEventListener('click', () => clicked());
      this.#controls.append(button);
      return this;
    }

    /** Fields are named after the row, for people who use a screen reader. */
    #add<T extends HTMLElement>(control: T): T {
      control.setAttribute('aria-label', this.#name);
      this.#controls.append(control);
      return control;
    }
  };
}

function make<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, className = '', text = ''): HTMLElementTagNameMap[Tag] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}
