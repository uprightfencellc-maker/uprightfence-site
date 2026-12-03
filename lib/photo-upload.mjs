/**
 * Upright Fence LLC — Yard / Lot Survey Photo Upload Handler (Cloudflare R2)
 * Strictly Web Platform APIs only — zero Node-specific globals or imports.
 * Validates magic bytes (JPEG, PNG, WebP), enforces 1 MB per-photo limit,
 * and stores verified photos in the Cloudflare R2 binding QUOTE_PHOTOS_BUCKET.
 */

export const MAX_PHOTO_BYTES = 1_048_576; // 1 MB per downscaled photo

function hasValue(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function buildCorsHeaders(env = {}, extra = {}) {
  const origin = hasValue(env?.CORS_ALLOWED_ORIGIN) ? env.CORS_ALLOWED_ORIGIN.trim() : '*';
  return {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    ...extra,
  };
}

function jsonResponse(status, body, env = {}, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: buildCorsHeaders(env, {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    }),
  });
}

/**
 * Detect genuine raster image format strictly via file magic bytes (never trusts extensions or Content-Type).
 * @param {Uint8Array} bytes
 * @returns {{ ext: 'jpg' | 'png' | 'webp', mime: string } | null}
 */
export function detectImageFormat(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }

  return null;
}

function randomHex(byteLength = 12) {
  const buf = new Uint8Array(byteLength);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

function buildPublicPhotoUrl(baseUrl, objectKey) {
  if (!hasValue(baseUrl)) return '';
  try {
    const parsed = new URL(baseUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    const prefix = parsed.toString().replace(/\/+$/, '');
    return `${prefix}/${objectKey}`;
  } catch {
    return '';
  }
}

export function handlePhotoOptions(env = {}) {
  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(env),
  });
}

/**
 * Handle POST /api/quote-photo (multipart/form-data with "file" or raw image/* body).
 * @param {Request} request
 * @param {Record<string, any>} [env]
 * @param {{ now?: Date }} [options]
 */
export async function handlePhotoUpload(request, env = {}, options = {}) {
  const bucket = env?.QUOTE_PHOTOS_BUCKET;
  if (!bucket || typeof bucket.put !== 'function') {
    return jsonResponse(
      503,
      {
        ok: false,
        code: 'PHOTO_UPLOAD_NOT_CONFIGURED',
        message: 'Direct photo storage is not configured on this host yet.',
      },
      env,
    );
  }

  const contentLength = request?.headers?.get?.('content-length');
  if (contentLength !== null && contentLength !== undefined) {
    const parsedLen = Number(contentLength);
    // Allow small multipart envelope overhead above 1 MB raw photo cap
    if (Number.isFinite(parsedLen) && parsedLen > MAX_PHOTO_BYTES + 65_536) {
      return jsonResponse(
        413,
        { ok: false, code: 'PHOTO_TOO_LARGE', message: 'Photo exceeds the 1 MB maximum size.' },
        env,
      );
    }
  }

  const contentType = String(request?.headers?.get?.('content-type') || '').toLowerCase();
  let bytes;
  let originalName = 'yard-photo';

  try {
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file');
      if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') {
        return jsonResponse(
          400,
          { ok: false, code: 'MISSING_FILE', message: 'Please attach an image file.' },
          env,
        );
      }
      if (typeof file.name === 'string' && file.name.trim()) {
        originalName = file.name.trim().slice(0, 80);
      }
      bytes = new Uint8Array(await file.arrayBuffer());
    } else {
      bytes = new Uint8Array(await request.arrayBuffer());
    }
  } catch {
    return jsonResponse(
      400,
      { ok: false, code: 'INVALID_UPLOAD', message: 'Could not read uploaded photo.' },
      env,
    );
  }

  if (!bytes || bytes.byteLength === 0) {
    return jsonResponse(
      400,
      { ok: false, code: 'MISSING_FILE', message: 'Uploaded photo is empty.' },
      env,
    );
  }

  if (bytes.byteLength > MAX_PHOTO_BYTES) {
    return jsonResponse(
      413,
      { ok: false, code: 'PHOTO_TOO_LARGE', message: 'Photo exceeds the 1 MB maximum size.' },
      env,
    );
  }

  const detected = detectImageFormat(bytes);
  if (!detected) {
    return jsonResponse(
      415,
      {
        ok: false,
        code: 'UNSUPPORTED_MEDIA_TYPE',
        message: 'Only JPEG, PNG, or WebP images are supported.',
      },
      env,
    );
  }

  const now = options?.now instanceof Date && !Number.isNaN(options.now.getTime()) ? options.now : new Date();
  const dateFolder = now.toISOString().slice(0, 10);
  const key = `leads/${dateFolder}/${randomHex(12)}.${detected.ext}`;

  try {
    await bucket.put(key, bytes, {
      httpMetadata: {
        contentType: detected.mime,
        cacheControl: 'private, max-age=31536000',
      },
      customMetadata: {
        originalName: originalName.replace(/[\u0000-\u001F\u007F]/g, '').slice(0, 80),
      },
    });
  } catch {
    return jsonResponse(
      502,
      { ok: false, code: 'STORAGE_ERROR', message: 'Could not store photo right now.' },
      env,
    );
  }

  const url = buildPublicPhotoUrl(env?.QUOTE_PHOTOS_PUBLIC_BASE_URL, key);
  return jsonResponse(
    201,
    {
      ok: true,
      key,
      filename: originalName,
      mime: detected.mime,
      sizeBytes: bytes.byteLength,
      url,
    },
    env,
  );
}
