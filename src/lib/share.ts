/* ==========================================================================
   SHARING — the phone's own share sheet when there is one, otherwise the link
   on the clipboard. No social-network script, button or pixel is involved.
   ========================================================================== */

export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed';

export async function shareLink(path: string, title: string): Promise<ShareResult> {
  const url = new URL(path, window.location.origin).toString();

  // Only on touch devices: on a computer the native sheet is slower than the
  // paste most people are about to do.
  if (typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ title, url });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    }
  }

  try {
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch {
    return 'failed';
  }
}
