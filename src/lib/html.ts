/** Login and status checks share API modules with the HTML screens. Only load
 * the DOM parser when the first HTML document actually arrives. */
export function parse(html: string) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- the existing parsers return synchronously.
  const parser: typeof import('node-html-parser') = require('node-html-parser');
  return parser.parse(html);
}
