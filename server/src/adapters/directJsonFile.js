import { mkdir, readFile, writeFile } from 'fs/promises';
import { dirname } from 'path';

/**
 * lowdb adapter that writes straight to the target file (no temp + rename).
 * Avoids EPERM on Windows / OneDrive where `rename('.db.json.tmp', 'db.json')` often fails.
 */
export class DirectJSONFile {
  /** @param {string} filename */
  constructor(filename) {
    this.filename = filename;
  }

  async read() {
    try {
      const raw = await readFile(this.filename, 'utf-8');
      return JSON.parse(raw);
    } catch (e) {
      if (e && e.code === 'ENOENT') return null;
      throw e;
    }
  }

  /** @param {unknown} obj */
  async write(obj) {
    await mkdir(dirname(this.filename), { recursive: true });
    await writeFile(this.filename, `${JSON.stringify(obj, null, 2)}\n`, 'utf-8');
  }
}
