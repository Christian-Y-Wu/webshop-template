import { NextRequest, NextResponse } from 'next/server';
import type { StoreSettings } from '@/config/settings-schema';
import { requireAdmin, writesAllowed } from '@/lib/admin/auth';
import { productsProblems, settingsProblems } from '@/lib/admin/check-save';
import { listVersions, readStoreFile, readVersion, versionFile, writeStoreFile } from '@/lib/admin/store-files';
import { readJson } from '@/lib/security/request';
import type { Product } from '@/lib/types';

/* ==========================================================================
   /api/admin/history — earlier versions of the settings and the products.

   GET   the list, newest first.
   POST  { id } puts one back. It goes through the same checks as a save, and
         the version it replaces joins the list — so a restore can be undone.
   ========================================================================== */

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return NextResponse.json({ error: denied.error }, { status: denied.status });
  return NextResponse.json({ versions: writesAllowed() ? await listVersions() : [], writable: writesAllowed() });
}

export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req, { mutation: true });
  if (denied) return NextResponse.json({ error: denied.error }, { status: denied.status });
  if (!writesAllowed()) return NextResponse.json({ error: 'read_only' }, { status: 403 });

  const parsed = await readJson(req, 4096);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: parsed.status });

  const id = typeof parsed.body.id === 'string' ? parsed.body.id : '';
  const file = versionFile(id);
  const contents = file ? await readVersion(id).catch(() => null) : null;
  if (!file || contents === null) return NextResponse.json({ error: 'unknown_version' }, { status: 404 });

  const problems =
    file === 'settings'
      ? settingsProblems(contents, await readStoreFile<Product[]>('products', []))
      : productsProblems(contents, await readStoreFile<StoreSettings>('settings', {}));
  if (problems.length > 0) return NextResponse.json({ error: 'invalid_version', problems }, { status: 400 });

  await writeStoreFile(file, contents);
  return NextResponse.json({ ok: true, file });
}
