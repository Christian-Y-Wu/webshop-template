'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Image, { type ImageProps } from 'next/image';

/** A real photo that steps aside for `fallback` when it can't be loaded: a
 *  deleted file or a dead address shouldn't leave a hole on a product page. */
export function Photo({ fallback, alt, ...props }: ImageProps & { fallback: ReactNode }) {
  const ref = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState<ImageProps['src'] | null>(null);

  // It may have failed before React was there to hear about it.
  useEffect(() => {
    const img = ref.current;
    if (img?.complete && img.naturalWidth === 0) setFailed(props.src);
  }, [props.src]);

  if (failed === props.src) return fallback;
  return <Image ref={ref} alt={alt} {...props} onError={() => setFailed(props.src)} />;
}
