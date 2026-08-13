import { Router } from 'express';
import type { Router as RouterType } from 'express';
import multer from 'multer';
import crypto from 'crypto';
import type { AuthRequest } from '../middleware/auth.js';
import { getStoreForRequest } from '../store/index.js';
import { logger } from '../lib/logger.js';

export const assetsRouter: RouterType = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPEG, PNG, WebP, GIF images are allowed'));
    }
  },
});

assetsRouter.post('/', upload.single('file'), async (req: AuthRequest, res) => {
  const userId = req.userId!;
  const file = req.file;

  if (!file) {
    res.status(400).json({ code: 'VALIDATION_ERROR', message: 'file is required' });
    return;
  }

  const store = getStoreForRequest(req);
  const assetId = crypto.randomUUID();
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const ext = file.originalname.split('.').pop() || 'jpg';
  const storagePath = `user/${userId}/${year}/${month}/${assetId}.${ext}`;

  try {
    const sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');

    await store.uploadAssetFile(storagePath, file.buffer, file.mimetype);

    const url = await store.getAssetFileUrl(storagePath);

    await store.createAsset({
      id: assetId,
      user_id: userId,
      storage_path: storagePath,
      mime: file.mimetype,
      size_bytes: file.size,
      sha256,
      width: null,
      height: null,
      created_at: now.toISOString(),
    });

    res.json({
      id: assetId,
      storage_path: storagePath,
      mime: file.mimetype,
      size_bytes: file.size,
      created_at: now.toISOString(),
      url,
    });
  } catch (err) {
    logger.error({ err }, 'asset.upload.error');
    res.status(500).json({ code: 'INTERNAL_ERROR', message: 'Upload failed' });
  }
});

assetsRouter.get('/', async (req: AuthRequest, res) => {
  const userId = req.userId!;
  const store = getStoreForRequest(req);
  const limit = Math.min(Number(req.query.limit) || 30, 100);
  const offset = Math.max(Number(req.query.offset) || 0, 0);

  try {
    const { data, has_more } = await store.listAssets(userId, limit, offset);
    const assets = await Promise.all(
      data.map(async (a) => {
        const url = await store.getAssetFileUrl(a.storage_path);
        return { ...a, url };
      }),
    );
    res.json({ assets, has_more });
  } catch (err) {
    res.status(500).json({ code: 'INTERNAL_ERROR', message: err instanceof Error ? err.message : 'Unknown error' });
  }
});

/** 鉴权后直接返回素材二进制（供扩展填入即梦，避免 image-proxy 对超长签名 URL 二次拉取失败） */
assetsRouter.get('/:id/file', async (req: AuthRequest, res) => {
  const userId = req.userId!;
  const id = String(req.params.id);
  const store = getStoreForRequest(req);

  try {
    const asset = await store.getAsset(userId, id);
    if (!asset) {
      res.status(404).json({ code: 'VALIDATION_ERROR', message: 'Asset not found' });
      return;
    }
    const buf = await store.readAssetFileBuffer(asset.storage_path);
    if (!buf || buf.length === 0) {
      res.status(404).json({ code: 'VALIDATION_ERROR', message: 'file missing' });
      return;
    }
    const ct = asset.mime?.startsWith('image/') ? asset.mime.split(';')[0].trim() : 'image/jpeg';
    res.setHeader('Content-Type', ct);
    res.setHeader('Cache-Control', 'private, max-age=120');
    res.end(buf);
  } catch (err) {
    logger.error({ err }, 'asset.file.read');
    res.status(500).json({ code: 'INTERNAL_ERROR', message: err instanceof Error ? err.message : 'Unknown error' });
  }
});

assetsRouter.delete('/:id', async (req: AuthRequest, res) => {
  const userId = req.userId!;
  const id = String(req.params.id);
  const store = getStoreForRequest(req);

  try {
    const asset = await store.deleteAsset(userId, id);
    if (!asset) {
      res.status(404).json({ code: 'VALIDATION_ERROR', message: 'Asset not found' });
      return;
    }
    await store.deleteAssetFile(asset.storage_path);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ code: 'INTERNAL_ERROR', message: err instanceof Error ? err.message : 'Unknown error' });
  }
});

assetsRouter.get('/:id/url', async (req: AuthRequest, res) => {
  const userId = req.userId!;
  const id = String(req.params.id);
  const store = getStoreForRequest(req);

  try {
    const asset = await store.getAsset(userId, id);
    if (!asset) {
      res.status(404).json({ code: 'VALIDATION_ERROR', message: 'Asset not found' });
      return;
    }
    const url = await store.getAssetFileUrl(asset.storage_path);
    res.json({ url });
  } catch (err) {
    res.status(500).json({ code: 'INTERNAL_ERROR', message: err instanceof Error ? err.message : 'Unknown error' });
  }
});
