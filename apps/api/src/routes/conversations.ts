import { Router } from 'express';
import type { Router as RouterType } from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { normalizeGenerationMode } from '@aigc/shared';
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
    mode: normalizeGenerationMode(conv.mode),
    title: conv.title,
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

/** 合并分镜关键帧 URL 到助手消息的 content_json.shot_image_urls（用于「生成画面」持久化） */
conversationRouter.patch('/:id/messages/:messageId', async (req: AuthRequest, res) => {
  const userId = req.userId!;
  const conversationId = String(req.params.id);
  const messageId = String(req.params.messageId);
  const store = getStoreForRequest(req);

  const incomingUrls = req.body?.shot_image_urls;
  const incomingAssetIds = req.body?.shot_image_asset_ids;
  const urlsOk = typeof incomingUrls === 'object' && incomingUrls !== null && !Array.isArray(incomingUrls);
  const assetsOk = typeof incomingAssetIds === 'object' && incomingAssetIds !== null && !Array.isArray(incomingAssetIds);
  if (!urlsOk && !assetsOk) {
    res.status(400).json({
      code: 'VALIDATION_ERROR',
      message: 'shot_image_urls and/or shot_image_asset_ids object required',
    });
    return;
  }

  const conv = await store.getConversation(userId, conversationId);
  if (!conv) {
    res.status(404).json({ code: 'VALIDATION_ERROR', message: 'Conversation not found' });
    return;
  }

  const msg = await store.getMessage(userId, messageId);
  if (!msg || msg.conversation_id !== conversationId) {
    res.status(404).json({ code: 'VALIDATION_ERROR', message: 'Message not found' });
    return;
  }
  if (msg.role !== 'assistant') {
    res.status(400).json({ code: 'VALIDATION_ERROR', message: 'Only assistant messages can carry shot_image_urls' });
    return;
  }

  const prev = (msg.content_json || {}) as Record<string, unknown>;
  const next: Record<string, unknown> = { ...prev };

  if (urlsOk && incomingUrls) {
    const prevShots = (prev.shot_image_urls || {}) as Record<string, string>;
    const mergedUrls: Record<string, string> = { ...prevShots };
    for (const [k, v] of Object.entries(incomingUrls as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) mergedUrls[k] = v.trim();
    }
    next.shot_image_urls = mergedUrls;
  }

  if (assetsOk && incomingAssetIds) {
    const prevA = (prev.shot_image_asset_ids || {}) as Record<string, string>;
    const mergedA: Record<string, string> = { ...prevA };
    for (const [k, v] of Object.entries(incomingAssetIds as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) mergedA[k] = v.trim();
    }
    next.shot_image_asset_ids = mergedA;
  }

  await store.updateMessageContentJson(userId, messageId, next);
  res.json({ content_json: next });
});

conversationRouter.post('/:id/messages\\:stream', async (req: AuthRequest, res) => {
  const userId = req.userId!;
  const { id } = req.params;
  const { content, intent, canvas_context } = req.body;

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

  await continueConversation(
    res, userId, String(id), content.trim(), ctx,
    typeof intent === 'string' ? intent : undefined,
    typeof canvas_context === 'string' ? canvas_context : undefined,
  );
});
