// One JSON file on this PC, written atomically, with backups beside it.
import fs from 'node:fs/promises';
import path from 'node:path';
import { emptyState, validate } from './model.js';

const KEEP_DAILY = 14;
const missing = (e) => e.code === 'ENOENT';

export class Store {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'planner.json');
    this.backups = path.join(dir, 'backups');
    this.queue = Promise.resolve();
    this.blocked = false; // set when the file is unreadable, so a save can never overwrite it
  }

  async load() {
    let raw;
    try {
      raw = await fs.readFile(this.file, 'utf8');
    } catch (e) {
      if (missing(e)) { this.blocked = false; return { state: emptyState(), isNew: true }; }
      this.blocked = true;
      return { error: `The data file could not be read: ${e.message}`, backups: await this.listBackups() };
    }
    try {
      const state = validate(JSON.parse(raw));
      this.blocked = false;
      return { state };
    } catch (e) {
      this.blocked = true;
      return { error: `The data file is damaged: ${e.message}`, backups: await this.listBackups() };
    }
  }

  save(state) {
    const run = this.queue.then(async () => {
      if (this.blocked) throw new Error('Saving is paused because the existing data file could not be read.');
      await this.#write(validate(state));
    });
    this.queue = run.catch(() => {});
    return run;
  }

  async #write(state) {
    await fs.mkdir(this.backups, { recursive: true });
    await this.#backup();
    const tmp = `${this.file}.tmp`;
    const handle = await fs.open(tmp, 'w');
    try {
      await handle.writeFile(JSON.stringify(state, null, 2), 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
    await fs.rename(tmp, this.file);
  }

  /** Keeps the version before the latest save, plus the first version of each day. */
  async #backup() {
    const day = new Date().toLocaleDateString('sv-SE');
    try {
      await fs.copyFile(this.file, path.join(this.backups, 'before-last-save.json'));
      await fs.copyFile(this.file, path.join(this.backups, `day-${day}.json`), fs.constants.COPYFILE_EXCL);
    } catch (e) {
      if (!missing(e) && e.code !== 'EEXIST') throw e;
    }
    const daily = (await fs.readdir(this.backups)).filter((f) => /^day-.*\.json$/.test(f)).sort();
    for (const f of daily.slice(0, -KEEP_DAILY)) await fs.unlink(path.join(this.backups, f));
  }

  /** Backups that are readable and valid, newest first. */
  async listBackups() {
    const names = await fs.readdir(this.backups).catch(() => []);
    const found = [];
    for (const name of names.filter((f) => /^(day-|before-).*\.json$/.test(f))) {
      try {
        const file = path.join(this.backups, name);
        validate(JSON.parse(await fs.readFile(file, 'utf8')));
        found.push({ name, savedAt: (await fs.stat(file)).mtime.toISOString() });
      } catch { /* a damaged backup is not offered */ }
    }
    return found.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  }

  async readBackup(name) {
    if (path.basename(name) !== name) throw new Error('Invalid backup name.');
    return validate(JSON.parse(await fs.readFile(path.join(this.backups, name), 'utf8')));
  }

  /** Replaces all data. The previous file is always kept under a new name first. */
  async replace(state) {
    validate(state);
    await this.queue;
    const kept = `replaced-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    await fs.mkdir(this.backups, { recursive: true });
    await fs.copyFile(this.file, path.join(this.backups, kept)).catch((e) => { if (!missing(e)) throw e; });
    this.blocked = false;
    await this.save(state);
    return state;
  }
}
