import { Router } from 'express';
import type { Router as RouterType } from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { createAndGenerate, type GenerationContext } from '../services/generation.js';
import { getStoreForRequest } from '../store/index.js';
import { logger } from '../lib/logger.js';
import { coerceGenerationMode } from '@aigc/shared';

export const generationRouter: RouterType = Router();

const idempotencyCache = new Map<string, { conversationId: string; createdAt: number }>();
const IDEMPOTENCY_TTL_MS = 10 * 60 * 1000;

setInterval(() => {
  const now = Date.now();
  for (const [key, val] of idempotencyCache) {
    if (now - val.createdAt > IDEMPOTENCY_TTL_MS) {
      idempotencyCache.delete(key);
    }
  }
}, 60_000);

function extractArkContext(req: AuthRequest): GenerationContext {
  return {
    store: getStoreForRequest(req),
    apiKey: req.headers['x-api-key'] as string | undefined,
    apiBaseUrl: req.headers['x-api-base-url'] as string | undefined,
    apiModel: req.headers['x-api-model'] as string | undefined,
  };
}

generationRouter.post('/', async (req: AuthRequest, res) => {
  const userId = req.userId!;
  const { mode, prompt_brief, asset_text, asset_ids, page_context, canvas_context } = req.body;

  const coercedMode = typeof mode === 'string' ? coerceGenerationMode(mode) : null;
  if (!coercedMode) {
    res.status(400).json({ code: 'VALIDATION_ERROR', message: 'Invalid or missing mode' });
    return;
  }
  if (!prompt_brief || typeof prompt_brief !== 'string' || !prompt_brief.trim()) {
    res.status(400).json({ code: 'VALIDATION_ERROR', message: 'prompt_brief is required' });
    return;
  }

  const idempotencyKey = req.headers['idempotency-key'] as string | undefined;
  if (idempotencyKey) {
    const cached = idempotencyCache.get(`${userId}:${idempotencyKey}`);
    if (cached) {
      logger.info({ idempotencyKey, conversationId: cached.conversationId }, 'idempotency.hit');
      res.status(409).json({
        code: 'DUPLICATE_REQUEST',
        message: 'Duplicate request',
        conversation_id: cached.conversationId,
      });
      return;
    }
  }

  const cacheKey = idempotencyKey ? `${userId}:${idempotencyKey}` : null;
  const ctx = extractArkContext(req);

  await createAndGenerate(res, userId, coercedMode, prompt_brief.trim(), ctx, asset_text, Array.isArray(asset_ids) ? asset_ids : undefined, page_context, (conversationId) => {
    if (cacheKey) {
      idempotencyCache.set(cacheKey, { conversationId, createdAt: Date.now() });
    }
  }, typeof canvas_context === 'string' ? canvas_context : undefined);
});
