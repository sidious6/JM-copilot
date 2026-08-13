// 批量变体生成路由：POST /v1/variants
import { Router } from 'express';
import type { Router as RouterType } from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { createAndGenerateVariant, type GenerationContext } from '../services/generation.js';
import { getStoreForRequest } from '../store/index.js';

export const variantRouter: RouterType = Router();

function extractArkContext(req: AuthRequest): GenerationContext {
  return {
    store: getStoreForRequest(req),
    apiKey: req.headers['x-api-key'] as string | undefined,
    apiBaseUrl: req.headers['x-api-base-url'] as string | undefined,
    apiModel: req.headers['x-api-model'] as string | undefined,
  };
}

variantRouter.post('/', async (req: AuthRequest, res) => {
  const userId = req.userId!;
  const { base_description, variant_labels, asset_ids, page_context } = req.body;

  if (!base_description || typeof base_description !== 'string' || !base_description.trim()) {
    res.status(400).json({ code: 'VALIDATION_ERROR', message: 'base_description is required' });
    return;
  }
  if (!Array.isArray(variant_labels) || variant_labels.length === 0) {
    res.status(400).json({ code: 'VALIDATION_ERROR', message: 'variant_labels must be a non-empty array' });
    return;
  }
  if (variant_labels.length > 10) {
    res.status(400).json({ code: 'VALIDATION_ERROR', message: 'variant_labels cannot exceed 10 items' });
    return;
  }

  const ctx = extractArkContext(req);
  const assetIds = Array.isArray(asset_ids) ? asset_ids.map(String) : [];

  await createAndGenerateVariant(
    res,
    userId,
    base_description.trim(),
    variant_labels.map(String),
    ctx,
    assetIds,
    page_context,
  );
});
