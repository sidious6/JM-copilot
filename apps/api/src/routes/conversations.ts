import { Router } from 'express';
import type { Router as RouterType } from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { getStoreForRequest } from '../store/index.js';
import { continueConversation, type GenerationContext } from '../services/generation.js';

export const conversationRouter: RouterType = Router();

conversationRouter.get('/:id', async (req: AuthRequest, res) => {
  const userId = req.userId!;
  const id = String(req.params.id);
  const store = getStoreForRequest(req);

  const conv = await store.getConversation(userId, id);
  if (!conv) {
    res.status(404).json({ code: 'VALIDATION_ERROR', message: 'Conversation not found' });
    return;
  }

  res.json({
    id: conv.id,
    status: conv.status,
    last_message_id: null,
    updated_at: conv.last_message_at,
  });
});

conversationRouter.get('/:id/messages', async (req: AuthRequest, res) => {
  const userId = req.userId!;
  const id = String(req.params.id);
  const limit = Math.min(Number(req.query.limit) || 50, 100);
  const store = getStoreForRequest(req);

  const conv = await store.getConversation(userId, id);
  if (!conv) {
    res.status(404).json({ code: 'VALIDATION_ERROR', message: 'Conversation not found' });
    return;
  }

  const { data: messages, has_more } = await store.listMessages(id, limit);
  res.json({ messages, has_more });
});

conversationRouter.post('/:id/messages\\:stream', async (req: AuthRequest, res) => {
  const userId = req.userId!;
  const { id } = req.params;
  const { content, intent } = req.body;

  if (!content || typeof content !== 'string' || !content.trim()) {
    res.status(400).json({ code: 'VALIDATION_ERROR', message: 'content is required' });
    return;
  }

  const ctx: GenerationContext = {
    store: getStoreForRequest(req),
    apiKey: req.headers['x-api-key'] as string | undefined,
    apiBaseUrl: req.headers['x-api-base-url'] as string | undefined,
    apiModel: req.headers['x-api-model'] as string | undefined,
  };

  await continueConversation(res, userId, String(id), content.trim(), ctx, typeof intent === 'string' ? intent : undefined);
});
