'use client';

import { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { useUI } from '@/components/providers/ui-provider';
import { importProducts, productsToCsv } from '@/lib/admin/products-csv';
import type { Product } from '@/lib/types';

/** Export to a spreadsheet, edit, import again. Nothing is saved until Save. */
export function SpreadsheetBar({
  products,
  onImport,
}: {
  products: Product[];
  onImport: (products: Product[], problems: string[]) => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const { toast } = useUI();

  function download() {
    const url = URL.createObjectURL(new Blob([productsToCsv(products)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `products-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    // After the click has been handled; revoking at once cancels it in Safari.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function upload(picked: File | undefined) {
    if (!picked) return;
    if (picked.size > 4 * 1024 * 1024) return onImport(products, ['That file is over 4 MB. Split it in two.']);
    setBusy(true);
    try {
      const result = importProducts(await picked.text(), products, new Date().toISOString().slice(0, 10));
      onImport(result.products, result.problems);
      toast({
        title: `${result.added} new, ${result.updated} updated`,
        description: result.problems.length ? `${result.problems.length} rows need a look` : 'Look them over, then Save products.',
        variant: result.problems.length ? 'default' : 'success',
      });
    } finally {
      setBusy(false);
      if (file.current) file.current.value = '';
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={download} className="btn-ghost text-sm">
        <Download size={15} /> {products.length ? 'Export CSV' : 'Download an empty CSV'}
      </button>
      <button type="button" onClick={() => file.current?.click()} disabled={busy} className="btn-ghost text-sm">
        <Upload size={15} /> Import CSV
      </button>
      <input
        ref={file}
        type="file"
        accept=".csv,text/csv"
        className="sr-only"
        aria-label="CSV file to import"
        tabIndex={-1}
        onChange={(e) => void upload(e.target.files?.[0])}
      />
    </div>
  );
}
