import { Router } from 'express';
import type { Router as RouterType } from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import type { StoryboardImageRequest } from '@aigc/shared';
import { getStoreForRequest } from '../store/index.js';
import { buildStoryboardImagePrompt, generateImageViaArk } from '../services/storyboard-image.js';
import { persistRemoteImageAsAsset } from '../services/persist-remote-asset.js';
import { logger } from '../lib/logger.js';

export const storyboardImagesRouter: RouterType = Router();

const DEFAULT_ARK_BASE = 'https://ark.cn-beijing.volces.com/api/v3';

function isShotItem(x: unknown): x is StoryboardImageRequest['shot'] {
  if (!x || typeof x !== 'object') return false;
  const o = x as Record<string, unknown>;
  return (
    typeof o.description === 'string' &&
    o.description.trim().length > 0 &&
    typeof o.scale === 'string' &&
    typeof o.camera === 'string' &&
    typeof o.duration === 'string' &&
    typeof o.shot === 'number'
  );
}

// POST /v1/storyboard-images
storyboardImagesRouter.post('/', async (req: AuthRequest, res) => {
  const body = req.body as Partial<StoryboardImageRequest>;
  const lang = body.lang === 'en' ? 'en' : 'zh';

  if (!isShotItem(body.shot)) {
    res.status(400).json({ code: 'VALIDATION_ERROR', message: 'Invalid or missing shot' });
    return;
  }

  const apiKey =
    process.env.ARK_IMAGE_API_KEY?.trim() ||
    (req.headers['x-api-key'] as string | undefined)?.trim() ||
    process.env.ARK_API_KEY?.trim();
  const baseUrl =
    (req.headers['x-api-base-url'] as string | undefined)?.trim() ||
    process.env.ARK_BASE_URL?.trim() ||
    DEFAULT_ARK_BASE;
  const model =
    (req.headers['x-api-image-model'] as string | undefined)?.trim() ||
    process.env.ARK_IMAGE_MODEL?.trim();

  if (!apiKey) {
    res.status(503).json({
      code: 'ARK_NOT_CONFIGURED',
      message: 'Configure ARK_IMAGE_API_KEY (分镜生图) or ARK_API_KEY in server .env',
    });
    return;
  }
  if (!model) {
    res.status(503).json({
      code: 'IMAGE_MODEL_NOT_CONFIGURED',
      message: 'Set ARK_IMAGE_MODEL in server .env (文生图接入点，与对话模型 ARK_MODEL 不同)',
    });
    return;
  }

  const size = process.env.ARK_IMAGE_SIZE?.trim() || '2K';
  const watermark = process.env.ARK_IMAGE_WATERMARK !== 'false';

  const prompt = buildStoryboardImagePrompt(body.shot, lang, body.overall_prompt);

  try {
    const { url: arkUrl } = await generateImageViaArk({
      apiKey,
      baseUrl,
      model,
      prompt,
      size,
      watermark,
    });

    const store = getStoreForRequest(req);
    const userId = req.userId!;
    try {
      const { assetId, url } = await persistRemoteImageAsAsset(store, userId, arkUrl);
      res.json({ image_url: url, asset_id: assetId });
    } catch (persistErr) {
      logger.error({ persistErr, arkUrl: arkUrl.slice(0, 80) }, 'storyboard-images.persist_failed');
      const pmsg = persistErr instanceof Error ? persistErr.message : 'persist failed';
      res.status(502).json({
        code: 'STORYBOARD_IMAGE_PERSIST_FAILED',
        message: `生成成功但保存到素材库失败：${pmsg}`,
      });
    }
  } catch (err) {
    logger.error({ err }, 'storyboard-images.failed');
    const msg = err instanceof Error ? err.message : 'Image generation failed';
    res.status(502).json({ code: 'IMAGE_GENERATION_FAILED', message: msg });
  }
});
