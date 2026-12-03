/**
 * Cloudflare Pages Function: GET /api/cms-callback
 * Completes GitHub OAuth flow for the Upright Fence Owner CMS (/admin/).
 */

import { handleCmsAuthCallback } from '../../lib/cms-oauth.mjs';

export async function onRequestGet(context) {
  return handleCmsAuthCallback(context?.request, context?.env || {});
}

export async function onRequest() {
  return new Response(JSON.stringify({ ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' }), {
    status: 405,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      Allow: 'GET',
    },
  });
}
