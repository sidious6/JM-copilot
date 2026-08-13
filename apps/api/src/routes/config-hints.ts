import { Router } from 'express';
import type { Router as RouterType } from 'express';

export const configHintsRouter: RouterType = Router();

const DEFAULT_ARK_BASE = 'https://ark.cn-beijing.volces.com/api/v3';

// GET /v1/config/ark-hints — 非敏感：供扩展与本地 .env 对齐 URL/Model（不返回任何密钥）
configHintsRouter.get('/ark-hints', (req, res) => {
  const baseUrl = process.env.ARK_BASE_URL?.trim() || DEFAULT_ARK_BASE;
  const model = process.env.ARK_MODEL?.trim() ?? '';
  const imageModel = process.env.ARK_IMAGE_MODEL?.trim() ?? '';
  const hasServerApiKey = Boolean(process.env.ARK_API_KEY?.trim());

  const forwarded = req.get('x-forwarded-proto');
  const host = req.get('host') ?? '';
  const fromRequest =
    forwarded && host
      ? `${String(forwarded).split(',')[0].trim()}://${host}`
      : '';
  const copilot_api_base_url = (
    process.env.PUBLIC_API_BASE_URL?.trim() ||
    process.env.API_PUBLIC_URL?.trim() ||
    fromRequest ||
    ''
  ).replace(/\/$/, '');

  res.json({
    base_url: baseUrl,
    model,
    image_model: imageModel,
    has_server_api_key: hasServerApiKey,
    has_image_model: Boolean(imageModel),
    copilot_api_base_url: copilot_api_base_url || undefined,
  });
});
