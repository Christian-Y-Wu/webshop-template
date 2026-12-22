/**
 * JSON that is safe inside a <script> tag. JSON.stringify leaves "<" alone, so
 * a product description containing "</script>" would end the tag early and the
 * rest would run as HTML. Escaped, it is the same data to a search engine.
 */
export function safeJson(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/** Renders a schema.org JSON-LD script tag. Server component. */
export function JsonLd({ data }: { data: object | object[] }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJson(data) }} />;
}
