import zlib from 'node:zlib';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

export interface CompressionOptions {
  /** Minimum payload size in bytes before compressing (default: 512) */
  thresholdBytes?: number;
  /** Brotli dynamic quality 0-11 (default: 4 — optimal speed/ratio for dynamic JSON APIs) */
  brotliQuality?: number;
  /** Gzip/Deflate compression level 1-9 (default: 6) */
  gzipLevel?: number;
}

type SupportedEncoding = 'br' | 'gzip' | 'deflate';

const COMPRESSIBLE_CONTENT_TYPE_RE =
  /^(?:application\/(?:json|problem\+json|javascript|xml)|text\/|image\/svg\+xml)/i;

function negotiateEncoding(acceptEncodingHeader?: string): SupportedEncoding | null {
  if (!acceptEncodingHeader) {
    return null;
  }

  const parsed = new Map<string, number>();
  for (const part of acceptEncodingHeader.split(',')) {
    const [rawName, ...params] = part.trim().toLowerCase().split(';');
    if (!rawName) continue;
    let q = 1;
    for (const p of params) {
      const [k, v] = p.trim().split('=');
      if (k === 'q' && v !== undefined) {
        const num = Number.parseFloat(v);
        if (!Number.isNaN(num)) q = num;
      }
    }
    parsed.set(rawName, q);
  }

  const wildcardQ = parsed.get('*') ?? 0;
  const score = (enc: SupportedEncoding): number => {
    if (parsed.has(enc)) return parsed.get(enc)!;
    return wildcardQ;
  };

  // Prefer Brotli -> Gzip -> Deflate on ties (best compression efficiency first)
  const rawCandidates: Array<{ enc: SupportedEncoding; q: number }> = [
    { enc: 'br', q: score('br') },
    { enc: 'gzip', q: score('gzip') },
    { enc: 'deflate', q: score('deflate') },
  ];
  const candidates = rawCandidates.filter((c) => c.q > 0);

  candidates.sort((a, b) => b.q - a.q);
  return candidates[0]?.enc ?? null;
}

function compressBuffer(
  input: Buffer,
  encoding: SupportedEncoding,
  brotliQuality: number,
  gzipLevel: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    if (encoding === 'br') {
      zlib.brotliCompress(
        input,
        {
          params: {
            [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT,
            [zlib.constants.BROTLI_PARAM_QUALITY]: brotliQuality,
          },
        },
        (err, result) => (err ? reject(err) : resolve(result)),
      );
      return;
    }

    if (encoding === 'gzip') {
      zlib.gzip(input, { level: gzipLevel }, (err, result) =>
        err ? reject(err) : resolve(result),
      );
      return;
    }

    zlib.deflate(input, { level: gzipLevel }, (err, result) =>
      err ? reject(err) : resolve(result),
    );
  });
}

function appendVaryAcceptEncoding(res: Response): void {
  const existing = res.getHeader('Vary');
  if (!existing) {
    res.setHeader('Vary', 'Accept-Encoding');
    return;
  }
  const value = Array.isArray(existing) ? existing.join(', ') : String(existing);
  if (!value.toLowerCase().includes('accept-encoding')) {
    res.setHeader('Vary', `${value}, Accept-Encoding`);
  }
}

/**
 * Production HTTP response compression middleware supporting Brotli (br), Gzip, and Deflate.
 * Enforces payload thresholds, compressible MIME filtering, Vary: Accept-Encoding,
 * and opt-out controls (x-no-compression / Cache-Control: no-transform).
 */
export function createResponseCompressionMiddleware(
  options: CompressionOptions = {},
): RequestHandler {
  const thresholdBytes = options.thresholdBytes ?? 512;
  const brotliQuality = options.brotliQuality ?? 4;
  const gzipLevel = options.gzipLevel ?? 6;

  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.method === 'HEAD' || req.headers['x-no-compression']) {
      next();
      return;
    }

    const encoding = negotiateEncoding(
      typeof req.headers['accept-encoding'] === 'string'
        ? req.headers['accept-encoding']
        : undefined,
    );

    if (!encoding) {
      next();
      return;
    }

    const originalWrite = res.write.bind(res);
    const originalEnd = res.end.bind(res);
    const chunks: Buffer[] = [];
    let ended = false;

    const collectChunk = (chunk: unknown, chunkEncoding?: BufferEncoding): void => {
      if (chunk === undefined || chunk === null) return;
      if (Buffer.isBuffer(chunk)) {
        chunks.push(chunk);
      } else if (typeof chunk === 'string') {
        chunks.push(Buffer.from(chunk, chunkEncoding || 'utf8'));
      } else if (chunk instanceof Uint8Array) {
        chunks.push(Buffer.from(chunk));
      }
    };

    res.write = ((
      chunk: unknown,
      encodingOrCb?: BufferEncoding | ((error: Error | null | undefined) => void),
      cb?: (error: Error | null | undefined) => void,
    ): boolean => {
      const enc = typeof encodingOrCb === 'string' ? encodingOrCb : undefined;
      collectChunk(chunk, enc);
      const callback = typeof encodingOrCb === 'function' ? encodingOrCb : cb;
      if (callback) callback(null);
      return true;
    }) as Response['write'];

    res.end = ((
      chunk?: unknown,
      encodingOrCb?: BufferEncoding | (() => void),
      cb?: () => void,
    ): Response => {
      if (ended) {
        return res;
      }
      ended = true;

      const enc = typeof encodingOrCb === 'string' ? encodingOrCb : undefined;
      const callback = typeof encodingOrCb === 'function' ? encodingOrCb : cb;

      if (typeof chunk !== 'function') {
        collectChunk(chunk, enc);
      }

      const rawBuffer = Buffer.concat(chunks);
      const contentType = String(res.getHeader('Content-Type') ?? '');
      const cacheControl = String(res.getHeader('Cache-Control') ?? '');
      const alreadyEncoded = Boolean(res.getHeader('Content-Encoding'));
      const status = res.statusCode;

      const shouldCompress =
        !alreadyEncoded &&
        status !== 204 &&
        status !== 304 &&
        rawBuffer.byteLength >= thresholdBytes &&
        COMPRESSIBLE_CONTENT_TYPE_RE.test(contentType) &&
        !cacheControl.toLowerCase().includes('no-transform');

      appendVaryAcceptEncoding(res);

      if (!shouldCompress) {
        if (rawBuffer.byteLength > 0 && !res.headersSent) {
          res.setHeader('Content-Length', String(rawBuffer.byteLength));
        }
        res.write = originalWrite;
        res.end = originalEnd;
        return originalEnd(rawBuffer, callback);
      }

      compressBuffer(rawBuffer, encoding, brotliQuality, gzipLevel)
        .then((compressed) => {
          // Only serve compressed payload if it actually shrinks the response
          const finalPayload =
            compressed.byteLength < rawBuffer.byteLength ? compressed : rawBuffer;

          if (!res.headersSent) {
            if (finalPayload === compressed) {
              res.setHeader('Content-Encoding', encoding);
              // Weak ETag transformation when representation encoding changes
              const etag = res.getHeader('ETag');
              if (typeof etag === 'string' && !etag.startsWith('W/')) {
                res.setHeader('ETag', `W/${etag}`);
              }
            }
            res.setHeader('Content-Length', String(finalPayload.byteLength));
          }

          res.write = originalWrite;
          res.end = originalEnd;
          originalEnd(finalPayload, callback);
        })
        .catch(() => {
          // Graceful fallback to uncompressed buffer if compression fails
          if (!res.headersSent) {
            res.setHeader('Content-Length', String(rawBuffer.byteLength));
          }
          res.write = originalWrite;
          res.end = originalEnd;
          originalEnd(rawBuffer, callback);
        });

      return res;
    }) as Response['end'];

    next();
  };
}
