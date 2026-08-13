import type { Response } from 'express';
import { v4 as uuid } from 'uuid';
import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions';
import { getArkClient } from '../lib/ark.js';
import type { DataStore } from '../store/index.js';
import { logger } from '../lib/logger.js';
import { buildSystemPrompt, buildUserMessage, buildCanvasSystemPrompt, buildVariantSystemPrompt, buildVariantUserMessage } from '../prompts/system.js';
import { normalizeGenerationMode, type GenerationMode, type BilingualResult, type PageContext, type VariantResult } from '@aigc/shared';
import { buildUserContentWithVision, messageRowToChatParam } from './vision-content.js';
import { reviewCompliance } from './compliance.js';

export interface GenerationContext {
  store: DataStore;
  apiKey?: string;
  apiBaseUrl?: string;
  apiModel?: string;
}

function parseResult(raw: string): BilingualResult | null {
  try {
    const parsed = JSON.parse(raw);
    if (parsed.zh && parsed.en) return parsed as BilingualResult;
  } catch {
    const match = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (match) {
      try {
        const parsed = JSON.parse(match[1].trim());
        if (parsed.zh && parsed.en) return parsed as BilingualResult;
      } catch { /* ignore */ }
    }
  }
  return null;
}

export async function streamGeneration(
  res: Response,
  userId: string,
  conversationId: string,
  messages: ChatCompletionMessageParam[],
  ctx: GenerationContext,
  mode?: GenerationMode,
): Promise<void> {
  const store = ctx.store;
  const messageId = uuid();
  const traceId = uuid();

  logger.info({ traceId, userId, conversationId, messageId }, 'generation.start');

  res.write(`data: ${JSON.stringify({ type: 'message.start', message_id: messageId, role: 'assistant' })}\n\n`);

  let fullContent = '';

  try {
    const { client, model } = getArkClient(ctx.apiKey, ctx.apiBaseUrl, ctx.apiModel);

    const stream = await client.chat.completions.create({
      model,
      messages,
      stream: true,
    });

    for await (const chunk of stream) {
      const delta = chunk.choices?.[0]?.delta?.content;
      if (delta) {
        fullContent += delta;
        res.write(`data: ${JSON.stringify({ type: 'message.delta', delta })}\n\n`);
      }
    }

    const result = parseResult(fullContent);
    const fallbackResult: BilingualResult = {
      zh: { prompt: fullContent, negative: '', params: '' },
      en: { prompt: fullContent, negative: '', params: '' },
    };
    const finalResult = result ?? fallbackResult;

    // Compliance review
    let complianceData = null;
    if (finalResult && mode !== 'canvas') {
      try {
        res.write(`data: ${JSON.stringify({ type: 'compliance.start' })}\n\n`);
        const compliance = await reviewCompliance(finalResult, mode ?? 'image', ctx);
        complianceData = compliance;
        res.write(`data: ${JSON.stringify({ type: 'compliance.end', compliance })}\n\n`);
      } catch (err) {
        logger.warn({ traceId, err }, 'compliance.skipped');
      }
    }

    await store.createMessage(messageId, conversationId, userId, 'assistant', fullContent, finalResult);
    await store.updateConversation(conversationId, { status: 'finished', last_message_at: new Date().toISOString() });

    res.write(`data: ${JSON.stringify({
      type: 'message.end',
      message_id: messageId,
      result: finalResult,
      usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    })}\n\n`);

    logger.info({ traceId, messageId }, 'generation.end');
  } catch (err: unknown) {
    logger.error({ traceId, err }, 'generation.error');

    await store.updateConversation(conversationId, { status: 'failed' });

    const errMsg = err instanceof Error ? err.message : 'Unknown upstream error';
    res.write(`data: ${JSON.stringify({
      type: 'error',
      code: 'UPSTREAM_ERROR',
      message: errMsg,
      retryable: true,
    })}\n\n`);
  } finally {
    res.end();
  }
}

export async function createAndGenerate(
  res: Response,
  userId: string,
  mode: GenerationMode,
  promptBrief: string,
  ctx: GenerationContext,
  assetText?: string,
  assetIds?: string[],
  pageContext?: PageContext,
  onConversationCreated?: (conversationId: string) => void,
  canvasContext?: string,
): Promise<void> {
  const store = ctx.store;
  const conversationId = uuid();
  const userMessageId = uuid();

  await store.createConversation(conversationId, userId, mode, promptBrief.slice(0, 50));
  onConversationCreated?.(conversationId);

  let assetInfo = '';
  if (assetIds && assetIds.length > 0) {
    const assets = await Promise.all(assetIds.map(id => store.getAsset(userId, id)));
    const valid = assets.filter(Boolean) as import('../store/types.js').AssetRow[];
    if (valid.length > 0) {
      assetInfo = valid.map((a, i) =>
        `第${i + 1}张参考图（在即梦正文中对应 @图片${i + 1}）: ${a.mime}, ${a.width || '?'}x${a.height || '?'}, ${Math.round((a.size_bytes || 0) / 1024)}KB`,
      ).join('\n');
    }
  }

  const userContent = buildUserMessage(promptBrief, assetText, assetInfo);
  await store.createMessage(userMessageId, conversationId, userId, 'user', userContent,
    assetIds && assetIds.length > 0 ? { asset_ids: assetIds } : null);

  const userPayload = await buildUserContentWithVision(store, userId, assetIds, userContent);
  const hasReferenceImages = Boolean(assetIds && assetIds.length > 0);

  const systemContent = mode === 'canvas'
    ? buildCanvasSystemPrompt(canvasContext)
    : buildSystemPrompt(mode, pageContext, { hasReferenceImages });

  const messages: ChatCompletionMessageParam[] = [
    { role: 'system', content: systemContent },
    { role: 'user', content: userPayload },
  ];

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Conversation-Id', conversationId);
  res.flushHeaders();

  await streamGeneration(res, userId, conversationId, messages, ctx, mode);
}

export async function continueConversation(
  res: Response,
  userId: string,
  conversationId: string,
  content: string,
  ctx: GenerationContext,
  intent?: string,
  canvasContext?: string,
): Promise<void> {
  const store = ctx.store;

  const conv = await store.getConversation(userId, conversationId);
  if (!conv) {
    res.status(404).json({ code: 'VALIDATION_ERROR', message: 'Conversation not found' });
    return;
  }

  const userMessageId = uuid();
  const userText = intent ? `[${intent}] ${content}` : content;

  await store.createMessage(userMessageId, conversationId, userId, 'user', userText);
  await store.updateConversation(conversationId, { status: 'running', last_message_at: new Date().toISOString() });

  const { data: history } = await store.listMessages(conversationId, 20);

  const mode = normalizeGenerationMode(conv.mode);
  const hasReferenceImages = history.some((m) => {
    if (m.role !== 'user') return false;
    const j = m.content_json as { asset_ids?: string[] } | null;
    return Boolean(j?.asset_ids?.length);
  });
  const historyParams = await Promise.all(
    history.map((m) => messageRowToChatParam(store, userId, m)),
  );

  // canvas 模式使用专用 system prompt，携带当前画布上下文
  const systemContent = mode === 'canvas'
    ? buildCanvasSystemPrompt(canvasContext)
    : buildSystemPrompt(mode, undefined, { hasReferenceImages });

  const messages: ChatCompletionMessageParam[] = [
    { role: 'system', content: systemContent },
    ...historyParams,
  ];

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  await streamGeneration(res, userId, conversationId, messages, ctx, mode);
}

// 解析变体生成结果
function parseVariantResult(raw: string): VariantResult | null {
  try {
    const parsed = JSON.parse(raw);
    if (parsed.base_style && Array.isArray(parsed.variants)) return parsed as VariantResult;
  } catch {
    const match = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (match) {
      try {
        const parsed = JSON.parse(match[1].trim());
        if (parsed.base_style && Array.isArray(parsed.variants)) return parsed as VariantResult;
      } catch { /* ignore */ }
    }
  }
  return null;
}

// 批量变体生成（SSE 流式，结果存入 conversation）
export async function createAndGenerateVariant(
  res: Response,
  userId: string,
  baseDescription: string,
  variantLabels: string[],
  ctx: GenerationContext,
  assetIds?: string[],
  pageContext?: PageContext,
  onConversationCreated?: (conversationId: string) => void,
): Promise<void> {
  const store = ctx.store;
  const conversationId = uuid();
  const userMessageId = uuid();
  const messageId = uuid();
  const traceId = uuid();

  await store.createConversation(conversationId, userId, 'image', baseDescription.slice(0, 50));
  onConversationCreated?.(conversationId);

  let assetInfo = '';
  if (assetIds && assetIds.length > 0) {
    const assets = await Promise.all(assetIds.map(id => store.getAsset(userId, id)));
    const valid = assets.filter(Boolean) as import('../store/types.js').AssetRow[];
    if (valid.length > 0) {
      assetInfo = valid.map((a, i) =>
        `第${i + 1}张参考图（在即梦正文中对应 @图片${i + 1}）: ${a.mime}, ${a.width || '?'}x${a.height || '?'}, ${Math.round((a.size_bytes || 0) / 1024)}KB`,
      ).join('\n');
    }
  }

  const userContent = buildVariantUserMessage(baseDescription, variantLabels, assetInfo);
  await store.createMessage(userMessageId, conversationId, userId, 'user', userContent,
    assetIds && assetIds.length > 0 ? { asset_ids: assetIds } : null);

  const userPayload = await buildUserContentWithVision(store, userId, assetIds, userContent);
  const hasReferenceImages = Boolean(assetIds && assetIds.length > 0);

  const messages: ChatCompletionMessageParam[] = [
    { role: 'system', content: buildVariantSystemPrompt(variantLabels, pageContext, hasReferenceImages) },
    { role: 'user', content: userPayload },
  ];

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Conversation-Id', conversationId);
  res.flushHeaders();

  logger.info({ traceId, userId, conversationId, messageId, variantCount: variantLabels.length }, 'variant.start');
  res.write(`data: ${JSON.stringify({ type: 'message.start', message_id: messageId, role: 'assistant' })}\n\n`);

  let fullContent = '';

  try {
    const { client, model } = getArkClient(ctx.apiKey, ctx.apiBaseUrl, ctx.apiModel);
    const stream = await client.chat.completions.create({ model, messages, stream: true });

    for await (const chunk of stream) {
      const delta = chunk.choices?.[0]?.delta?.content;
      if (delta) {
        fullContent += delta;
        res.write(`data: ${JSON.stringify({ type: 'message.delta', delta })}\n\n`);
      }
    }

    const variantResult = parseVariantResult(fullContent);

    // 将变体结果包装为 BilingualResult 存储（zh/en prompt 取第一个变体作为代表）
    const fallbackResult: BilingualResult = {
      zh: { prompt: fullContent, negative: '', params: '' },
      en: { prompt: fullContent, negative: '', params: '' },
    };
    const storeResult: BilingualResult = variantResult
      ? {
          zh: { prompt: variantResult.base_style, negative: '', params: variantResult.params || '', variants: variantResult.variants },
          en: { prompt: variantResult.base_style, negative: '', params: variantResult.params || '', variants: variantResult.variants },
        }
      : fallbackResult;

    await store.createMessage(messageId, conversationId, userId, 'assistant', fullContent, storeResult);
    await store.updateConversation(conversationId, { status: 'finished', last_message_at: new Date().toISOString() });

    res.write(`data: ${JSON.stringify({
      type: 'message.end',
      message_id: messageId,
      result: storeResult,
      variant_result: variantResult,
      usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    })}\n\n`);

    logger.info({ traceId, messageId }, 'variant.end');
  } catch (err: unknown) {
    logger.error({ traceId, err }, 'variant.error');
    await store.updateConversation(conversationId, { status: 'failed' });
    const errMsg = err instanceof Error ? err.message : 'Unknown upstream error';
    res.write(`data: ${JSON.stringify({ type: 'error', code: 'UPSTREAM_ERROR', message: errMsg, retryable: true })}\n\n`);
  } finally {
    res.end();
  }
}
