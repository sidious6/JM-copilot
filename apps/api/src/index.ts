import './env.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { logger } from './lib/logger.js';
import { authMiddleware } from './middleware/auth.js';
import { initStore, hasSupabaseConfig } from './store/index.js';
import { generationRouter } from './routes/generations.js';
import { conversationRouter } from './routes/conversations.js';
import { promptConfigRouter } from './routes/prompt-config.js';
import { historyRouter } from './routes/history.js';
import { favoritesRouter } from './routes/favorites.js';
import { presetsRouter } from './routes/presets.js';
import { assetsRouter } from './routes/assets.js';
import { variantRouter } from './routes/variants.js';
import { configHintsRouter } from './routes/config-hints.js';
import { storyboardImagesRouter } from './routes/storyboard-images.js';
import { imageProxyRouter } from './routes/image-proxy.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

async function start() {
  await initStore();

  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(
    helmet({
      // 允许浏览器扩展页（chrome-extension://）以 <img> 加载本机 API 上的静态资源
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(cors({ exposedHeaders: ['X-Conversation-Id'] }));
  app.use(express.json({ limit: '2mb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', local: true, cloud: hasSupabaseConfig(), timestamp: new Date().toISOString() });
  });

  // prompt-config does not require auth
  app.use('/v1/prompt-config', promptConfigRouter);

  // always serve local asset files (SQLite store is always available)
  const assetsDir = join(__dirname, '../../../data/assets');
  app.use('/v1/assets/file', express.static(assetsDir));

  app.use('/v1', authMiddleware);

  app.use('/v1/config', configHintsRouter);

  app.use('/v1/generations', generationRouter);
  app.use('/v1/conversations', conversationRouter);
  app.use('/v1/history', historyRouter);
  app.use('/v1/favorites', favoritesRouter);
  app.use('/v1/presets', presetsRouter);
  app.use('/v1/assets', assetsRouter);
  app.use('/v1/variants', variantRouter);
  app.use('/v1/storyboard-images', storyboardImagesRouter);
  app.use('/v1/image-proxy', imageProxyRouter);

  app.listen(PORT, () => {
    logger.info(`API server running on port ${PORT} (local: always, cloud: ${hasSupabaseConfig() ? 'available' : 'not configured'})`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
