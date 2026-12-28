import type { PhoneReport } from '@shared/phone';
import type { PhoneServices } from './answer';
import { Pairing } from './pairing';
import { PhoneServer } from './server';

const CHECK_NETWORK_MS = 10_000;
const KEEP_AWAKE_MS = 15 * 60_000;

interface Options extends Omit<PhoneServices, 'pairing' | 'onSong'> {
  path: string;
  host?: string;
  port: number;
  power: Pick<Electron.PowerSaveBlocker, 'start' | 'stop'>;
  onReport: (report: PhoneReport) => void;
}

export class PhoneAccess {
  readonly #options: Options;
  #report: PhoneReport = { state: 'off' };
  #enabled = false;
  #pending = Promise.resolve();
  #pairing?: Pairing;
  #server?: PhoneServer;
  #addresses: string[] = [];
  #port = 0;
  #watch?: NodeJS.Timeout;
  #expiry?: NodeJS.Timeout;
  #sleep?: NodeJS.Timeout;
  #blocker?: number;

  constructor(options: Options) {
    this.#options = options;
  }

  get report(): PhoneReport {
    return this.#report;
  }

  configure({ enabled }: { enabled: boolean }): void {
    if (this.#enabled === enabled) return;
    this.#enabled = enabled;
    if (enabled) {
      // Reusing a port must wait for the previous listener to close.
      this.#pending = this.#pending.then(() => this.#start());
    } else {
      clearInterval(this.#watch);
      clearTimeout(this.#expiry);
      this.#letSleep();
      this.#publish({ state: 'off' });
      this.#pending = this.#pending.then(() => this.#stop());
    }
  }

  newCode(): void {
    this.#pairing?.newCode();
  }

  async removePhone(id: string): Promise<void> {
    const saved = this.#pairing?.remove(id);
    // Break existing streams immediately, even while the change is being saved.
    this.#server?.dropPhone(id);
    await saved;
  }

  async dispose(): Promise<void> {
    this.configure({ enabled: false });
    await this.#pending;
  }

  async #start(): Promise<void> {
    if (!this.#enabled) return;
    const { path, port, host, root, library, find, shrink, onHeard } = this.#options;
    try {
      const pairing = await Pairing.open(path, () => this.#refresh());
      if (!this.#enabled) return;
      const server = new PhoneServer({
        pairing, root, library, find, shrink, onHeard,
        addresses: () => this.#addresses,
        onSong: () => this.#keepAwake(),
      });
      this.#port = await server.listen(port, host);
      this.#server = server;
      this.#pairing = pairing;
      if (!this.#enabled) return;
      this.#watch = setInterval(() => this.#refresh(true), CHECK_NETWORK_MS);
      this.#refresh();
    } catch (error) {
      await this.#stop();
      if (!this.#enabled) return;
      const busy = error instanceof Error && 'code' in error && error.code === 'EADDRINUSE';
      this.#publish({
        state: 'failed',
        reason: busy ? 'Another program uses port ' + port + '.' : 'Phone access could not start. Turn it off and try again.',
      });
    }
  }

  async #stop(): Promise<void> {
    clearInterval(this.#watch);
    clearTimeout(this.#expiry);
    const server = this.#server;
    const pairing = this.#pairing;
    this.#pairing = undefined;
    this.#server = undefined;
    await server?.close();
    await pairing?.settled().catch(() => console.warn('The last phone change could not be saved.'));
  }

  #refresh(networkOnly = false): void {
    if (!this.#enabled || !this.#pairing) return;
    // One refresh per network check, rather than one for every album cover.
    const before = this.#addresses;
    try {
      this.#addresses = this.#options.addresses();
    } catch {
      this.#addresses = [];
    }
    const { text: code, expiresAt } = this.#pairing.code();
    if (networkOnly && this.#report.state === 'on' && code === this.#report.code &&
        before.join() === this.#addresses.join()) return;
    const [address = null, ...otherAddresses] = this.#addresses.map(ip => 'http://' + ip + ':' + this.#port);
    if (this.#report.state !== 'on' || expiresAt !== this.#report.expiresAt) {
      clearTimeout(this.#expiry);
      this.#expiry = setTimeout(() => this.#refresh(), Math.max(1, expiresAt - Date.now()));
    }
    this.#publish({ state: 'on', address, otherAddresses, code, expiresAt, phones: this.#pairing.phones });
  }

  #publish(report: PhoneReport): void {
    this.#report = report;
    this.#options.onReport(report);
  }

  #keepAwake(): void {
    if (!this.#enabled) return;
    this.#blocker ??= this.#options.power.start('prevent-app-suspension');
    clearTimeout(this.#sleep);
    this.#sleep = setTimeout(() => this.#letSleep(), KEEP_AWAKE_MS);
  }

  #letSleep(): void {
    clearTimeout(this.#sleep);
    if (this.#blocker !== undefined) this.#options.power.stop(this.#blocker);
    this.#blocker = undefined;
  }
}
