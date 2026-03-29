import { Router } from 'express';
import type { Router as RouterType } from 'express';
import type { PromptConfig } from '@aigc/shared';

export const promptConfigRouter: RouterType = Router();

// GET /v1/prompt-config - Download prompt configuration
promptConfigRouter.get('/', (_req, res) => {
  const config: PromptConfig = {
    config_version: '0.1.0',
    modes: ['text2img', 'img2img', 'text2video', 'img2video'],
    quick_actions: [
      { id: 'more_cinematic', label_zh: '更电影感', label_en: 'More cinematic', intent: 'more_cinematic' },
      { id: 'more_realistic', label_zh: '更写实', label_en: 'More realistic', intent: 'more_realistic' },
      { id: 'more_concise', label_zh: '更简洁', label_en: 'More concise', intent: 'more_concise' },
      { id: 'enhance_camera', label_zh: '加强运镜', label_en: 'Enhance camera movement', intent: 'enhance_camera' },
    ],
    output_schema: {},
    compat_rules: {},
  };

  res.json(config);
});
