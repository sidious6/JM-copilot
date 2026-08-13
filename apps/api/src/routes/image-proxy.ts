import { Router } from 'express';
import type { Router as RouterType } from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { logger } from '../lib/logger.js';

export const imageProxyRouter: RouterType = Router();

const MAX_BYTES = 30 * 1024 * 1024;

/** 仅允许常见图床/CDN，降低 SSRF 风险（需登录态） */
function isAllowedImageUrl(url: URL): boolean {
  if (url.pathname.startsWith('/v1/assets/file/')) {
    return true;
  }
  const h = url.hostname.toLowerCase();
  if (h === 'localhost' || h === '127.0.0.1') return true;
  const suffixes = [
    'volces.com',
    'volcengineapi.com',
    'volcengine.com',
    'supabase.co',
    'byteimg.com',
    'bytecdn.cn',
    'aliyuncs.com',
    'myqcloud.com',
    'qcloud.com',
    'amazonaws.com',
    'cloudfront.net',
    'googleusercontent.com',
  ];
  return suffixes.some((s) => h === s || h.endsWith(`.${s}`));
}

/**
 * GET /v1/image-proxy?url=encodeURIComponent(https://...)
 * 供扩展 Service Worker 拉取防盗链/跨域图片，再注入即梦参考图上传框。
 */
imageProxyRouter.get('/', async (req: AuthRequest, res) => {
  const raw = req.query.url;
  if (typeof raw !== 'string' || !raw.trim()) {
    res.status(400).json({ code: 'VALIDATION_ERROR', message: 'url required' });
    return;
  }

  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    res.status(400).json({ code: 'VALIDATION_ERROR', message: 'invalid url' });
    return;
  }

  if (target.protocol !== 'https:' && target.protocol !== 'http:') {
    res.status(400).json({ code: 'VALIDATION_ERROR', message: 'invalid protocol' });
    return;
  }

  if (!isAllowedImageUrl(target)) {
    logger.warn({ host: target.hostname }, 'image-proxy.host_denied');
    res.status(403).json({ code: 'FORBIDDEN', message: 'host not allowed' });
    return;
  }

  try {
    const upstream = await fetch(target.toString(), {
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; PromptCopilot-ImageProxy/1)',
        Accept: 'image/*,*/*;q=0.8',
      },
    });

    if (!upstream.ok) {
      logger.warn({ status: upstream.status, url: target.origin }, 'image-proxy.upstream_error');
      res.status(502).json({ code: 'UPSTREAM', message: `upstream ${upstream.status}` });
      return;
    }

    const ct = upstream.headers.get('content-type') || '';
    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.length > MAX_BYTES) {
      res.status(413).json({ code: 'TOO_LARGE', message: 'image too large' });
      return;
    }

    const outType =
      ct.startsWith('image/') ? ct.split(';')[0].trim() : 'image/jpeg';
    res.setHeader('Content-Type', outType);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.end(buf);
  } catch (err) {
    logger.warn({ err }, 'image-proxy.failed');
    res.status(502).json({ code: 'UPSTREAM', message: 'fetch failed' });
  }
});
