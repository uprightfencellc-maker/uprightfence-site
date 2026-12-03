/**
 * Cloudflare Pages Function: POST /api/quote-photo
 * Validates JPEG/PNG/WebP magic bytes and uploads yard/survey photos to Cloudflare R2 (QUOTE_PHOTOS_BUCKET).
 */

import { handlePhotoOptions, handlePhotoUpload } from '../../lib/photo-upload.mjs';

export async function onRequestOptions(context) {
  return handlePhotoOptions(context?.env || {});
}

export async function onRequestPost(context) {
  return handlePhotoUpload(context?.request, context?.env || {});
}

export async function onRequest() {
  return new Response(JSON.stringify({ ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' }), {
    status: 405,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      Allow: 'POST, OPTIONS',
    },
  });
}
