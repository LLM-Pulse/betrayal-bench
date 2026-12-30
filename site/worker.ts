/**
 * Minimal fallback Cloudflare Worker for BetrayalBench (betrayal.llmpulse.ai).
 *
 * Cost & Security architecture:
 * - Static files (HTML, JS, CSS, JSON chunks, images) are served directly by Cloudflare Static
 *   Assets at ZERO Worker invocations and unlimited free egress, with strict security headers
 *   applied natively via `public/_headers`.
 * - This fallback Worker only executes on non-GET/HEAD requests or unmapped routes, rejecting
 *   write methods with 405 Method Not Allowed. Zero secrets, zero cookies, zero DB bindings.
 */

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy':
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', {
        status: 405,
        headers: {
          Allow: 'GET, HEAD',
          ...SECURITY_HEADERS,
        },
      });
    }
    return new Response('Not Found', {
      status: 404,
      headers: SECURITY_HEADERS,
    });
  },
};
