import { Router } from 'express';
import type { Router as RouterType } from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { normalizeGenerationMode } from '@aigc/shared';
import { getStoreForRequest } from '../store/index.js';

export const historyRouter: RouterType = Router();

historyRouter.get('/', async (req: AuthRequest, res) => {
  const userId = req.userId!;
  const limit = Math.min(Number(req.query.limit) || 30, 100);
  const offset = Math.max(Number(req.query.offset) || 0, 0);
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const mode = typeof req.query.mode === 'string' ? req.query.mode.trim() : '';

  try {
    const { data, has_more } = await getStoreForRequest(req).listConversations(userId, limit, offset, search || undefined, mode || undefined);
    res.json({
      conversations: data.map((c) => ({ ...c, mode: normalizeGenerationMode(c.mode) })),
      has_more,
    });
  } catch (err) {
    res.status(500).json({ code: 'INTERNAL_ERROR', message: err instanceof Error ? err.message : 'Unknown error' });
  }
});

historyRouter.delete('/:id', async (req: AuthRequest, res) => {
  const userId = req.userId!;
  const id = String(req.params.id);

  try {
    await getStoreForRequest(req).deleteConversation(userId, id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ code: 'INTERNAL_ERROR', message: err instanceof Error ? err.message : 'Unknown error' });
  }
});
