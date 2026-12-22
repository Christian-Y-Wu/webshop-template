import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import builtProducts from '@/lib/data/custom-products.json';
import builtSettings from '@/config/store-settings.json';

/* ==========================================================================
   STORE FILES — the two JSON files that ARE the store, and their history.

   Every save first puts the previous version in .studio/history (not in git),
   so "undo" is always possible, also for someone who has never used git. The
   write itself goes to a temporary file and is then renamed into place: a
   crash halfway leaves the old file, never half a file.

   Only under `next dev`. A deployed store can't be edited, so there it answers
   with what it was built with and never opens a file.
   ========================================================================== */

export type StoreFile = 'settings' | 'products';

// The turbopackIgnore comments below matter: without them the bundler can't
// tell which files are meant, and packs the whole project (docs, history and
// all) into the deployed server.
const ROOT = process.cwd();
const PATHS: Record<StoreFile, string> = {
  settings: path.join(ROOT, 'src', 'config', 'store-settings.json'),
  products: path.join(ROOT, 'src', 'lib', 'data', 'custom-products.json'),
};
const BUILT: Record<StoreFile, unknown> = { settings: builtSettings, products: builtProducts };
const HISTORY = path.join(ROOT, '.studio', 'history');
const KEEP = 40;

/** "settings-2026-12-21T09-30-00-123Z.json" — nothing else is a version. */
const VERSION = /^(settings|products)-(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z)\.json$/;

export async function readStoreFile<T>(file: StoreFile, fallback: T): Promise<T> {
  if (process.env.NODE_ENV === 'production') return BUILT[file] as T;
  try {
    return JSON.parse(await readFile(/* turbopackIgnore: true */ PATHS[file], 'utf8')) as T;
  } catch {
    return fallback;
  }
}

export async function writeStoreFile(file: StoreFile, data: unknown): Promise<void> {
  const target = PATHS[file];
  const next = `${JSON.stringify(data, null, 2)}\n`;
  const previous = await readFile(/* turbopackIgnore: true */ target, 'utf8').catch(() => null);
  if (previous === next) return;

  if (previous !== null) await keepVersion(file, previous);
  const temporary = `${target}.${process.pid}.tmp`;
  await writeFile(/* turbopackIgnore: true */ temporary, next, 'utf8');
  await rename(/* turbopackIgnore: true */ temporary, target);
}

async function keepVersion(file: StoreFile, contents: string): Promise<void> {
  await mkdir(/* turbopackIgnore: true */ HISTORY, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  await writeFile(/* turbopackIgnore: true */ path.join(HISTORY, `${file}-${stamp}.json`), contents, 'utf8');
  const old = (await versionNames(file)).slice(KEEP);
  await Promise.all(old.map((name) => rm(/* turbopackIgnore: true */ path.join(HISTORY, name), { force: true })));
}

async function versionNames(file?: StoreFile): Promise<string[]> {
  const names = await readdir(/* turbopackIgnore: true */ HISTORY).catch(() => [] as string[]);
  return names
    .filter((name) => VERSION.test(name) && (!file || name.startsWith(`${file}-`)))
    .sort((a, b) => stampOf(b).localeCompare(stampOf(a)));
}

const stampOf = (name: string) => VERSION.exec(name)?.[2] ?? '';

export interface StoredVersion {
  id: string;
  file: StoreFile;
  savedAt: string;
  /** What it holds, so a list of dates means something. */
  summary: string;
}

export async function listVersions(): Promise<StoredVersion[]> {
  return Promise.all(
    (await versionNames()).map(async (name) => {
      const [, file, stamp] = VERSION.exec(name)! as unknown as [string, StoreFile, string];
      const [date, time] = stamp.split('T');
      const [h, m, s, ms] = time.replace('Z', '').split('-');
      return { id: name, file, savedAt: `${date}T${h}:${m}:${s}.${ms}Z`, summary: await describe(file, name) };
    }),
  );
}

async function describe(file: StoreFile, name: string): Promise<string> {
  const data = await readVersion(name).catch(() => null);
  if (file === 'products') {
    const count = Array.isArray(data) ? data.length : 0;
    return `${count} product${count === 1 ? '' : 's'}`;
  }
  const settings = (data ?? {}) as { name?: string };
  const count = Object.keys(settings).length;
  return `${settings.name ?? 'Default name'} · ${count} setting${count === 1 ? '' : 's'} changed from the defaults`;
}

/** The contents of a version. Throws on anything that isn't one of ours. */
export async function readVersion(id: string): Promise<unknown> {
  if (!VERSION.test(id)) throw new Error('unknown version');
  return JSON.parse(await readFile(/* turbopackIgnore: true */ path.join(HISTORY, id), 'utf8'));
}

export function versionFile(id: string): StoreFile | null {
  return (VERSION.exec(id)?.[1] as StoreFile | undefined) ?? null;
}
