/** Text for inside an XML element or attribute. Characters XML 1.0 has no way
 *  to write (most control characters) are dropped, or one of them would make
 *  the whole feed unreadable. */
export function xml(value: string | number): string {
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
