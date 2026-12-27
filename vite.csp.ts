import type { Plugin } from 'vite';

// GitHub Pages kann keine Header setzen, deshalb steht die Richtlinie als Meta-Tag im gebauten HTML.
// Im Entwicklungsserver fehlt sie, weil Vite dort eingebettete Skripte braucht; geprüft wird der Build.
export const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "worker-src 'self'",
  // React und Radix setzen Maße über style-Attribute.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  "connect-src 'self' https://scannables.scdn.co https://tomhenniger.goatcounter.com",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "require-trusted-types-for 'script'",
  'trusted-types handschrift',
].join('; ');

export function csp(): Plugin {
  return {
    name: 'handschrift-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: () => [
        { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
      ],
    },
  };
}
