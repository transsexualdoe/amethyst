import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import type { PairedPhone } from '@shared/phone';
import { z } from 'zod';
import { JsonFile } from '../storage/json-file';

const savedPhones = z.array(z.object({
  id: z.uuid(),
  name: z.string(),
  pairedAt: z.iso.datetime(),
  lastSeenAt: z.iso.datetime(),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
}));
type SavedPhones = z.infer<typeof savedPhones>;

const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
function freshCode() {
  const text = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return { text, expiresAt: Date.now() + 5 * 60_000 };
}

function hash(key: string): Buffer {
  return createHash('sha256').update(key).digest();
}

export class Pairing {
  readonly #file: JsonFile<SavedPhones>;
  readonly #changed: () => void;
  readonly #blocked = new Set<string>();
  #saved: SavedPhones;
  #code = freshCode();
  #wrong = 0;

  private constructor(file: JsonFile<SavedPhones>, saved: SavedPhones, changed: () => void) {
    this.#file = file;
    this.#saved = saved;
    this.#changed = changed;
  }

  static async open(path: string, changed = () => {}): Promise<Pairing> {
    const file = new JsonFile(path, { schema: savedPhones, fallback: () => [] });
    return new Pairing(file, await file.read(), changed);
  }

  get phones(): PairedPhone[] {
    return this.#saved.map(({ id, name, pairedAt, lastSeenAt }) => ({ id, name, pairedAt, lastSeenAt }));
  }

  code(): Readonly<{ text: string; expiresAt: number }> {
    if (Date.now() >= this.#code.expiresAt) this.#renew();
    return this.#code;
  }

  newCode(): void {
    this.#renew();
    this.#changed();
  }

  #renew(): void {
    this.#code = freshCode();
    this.#wrong = 0;
  }

  async pair(code: string, userAgent: string): Promise<string | null> {
    if (code.replace(/\s+/g, '').toUpperCase() !== this.code().text) {
      if (++this.#wrong >= 5) this.newCode();
      return null;
    }
    // Consume this code before another request can use it during the write.
    this.#renew();
    const key = randomBytes(32).toString('base64url');
    const name = /iPhone/i.test(userAgent) ? 'iPhone' : /Android/i.test(userAgent) ? 'Android phone' : 'Phone';
    const now = new Date().toISOString();
    const id = randomUUID();
    this.#saved = [...this.#saved, { id, name, pairedAt: now, lastSeenAt: now, digest: hash(key).toString('hex') }];
    try {
      await this.#save();
    } catch (error) {
      this.#saved = this.#saved.filter((phone) => phone.id !== id);
      throw error;
    } finally {
      this.#changed();
    }
    return key;
  }

  check(key: string | undefined): string | null {
    if (!key || key.length !== 43) return null;
    const digest = hash(key);
    const phone = this.#saved.find((entry) => timingSafeEqual(Buffer.from(entry.digest, 'hex'), digest));
    if (!phone || this.#blocked.has(phone.id)) return null;
    // Loading an album can request dozens of covers at once.
    if (Date.now() - Date.parse(phone.lastSeenAt) >= 60_000) {
      phone.lastSeenAt = new Date().toISOString();
      this.#save().catch(() => console.warn('Could not save when a phone was last seen.'));
      this.#changed();
    }
    return phone.id;
  }

  async remove(id: string): Promise<void> {
    // Block the key now. Keep the row available to retry if the disk is full.
    this.#blocked.add(id);
    try {
      await this.#save();
    } catch {
      throw new Error('The phone is blocked for now. Removal could not be saved. Try again before restarting phone access.');
    }
    this.#saved = this.#saved.filter((phone) => phone.id !== id);
    this.#blocked.delete(id);
    this.#changed();
  }

  #save(): Promise<void> {
    return this.#file.write(this.#saved.filter((phone) => !this.#blocked.has(phone.id)));
  }

  settled(): Promise<void> {
    return this.#file.settled();
  }
}
