import { NextRequest, NextResponse } from 'next/server';
import type { StoreSettings } from '@/config/settings-schema';
import { requireAdmin, writesAllowed } from '@/lib/admin/auth';
import { productsProblems } from '@/lib/admin/check-save';
import { readStoreFile, writeStoreFile } from '@/lib/admin/store-files';
import { readJson } from '@/lib/security/request';

/* ==========================================================================
   PUT /api/admin/products — write custom-products.json from the Admin
   Studio's product manager. Local development only, like the config route.
   ========================================================================== */

const MAX_PRODUCTS = 4 * 1024 * 1024;

export async function PUT(req: NextRequest) {
  const denied = await requireAdmin(req, { mutation: true });
  if (denied) return NextResponse.json({ error: denied.error }, { status: denied.status });

  if (!writesAllowed()) {
    return NextResponse.json({ error: 'read_only' }, { status: 403 });
  }

  const parsed = await readJson(req, MAX_PRODUCTS);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: parsed.status });

  const { products } = parsed.body;
  const problems = productsProblems(products, await readStoreFile<StoreSettings>('settings', {}));
  if (problems.length > 0) {
    return NextResponse.json({ error: 'invalid_products', problems }, { status: 400 });
  }

  await writeStoreFile('products', products);
  return NextResponse.json({ ok: true });
}
