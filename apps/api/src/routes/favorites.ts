import { Router } from 'express';
import type { Router as RouterType } from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { getStoreForRequest } from '../store/index.js';

export const favoritesRouter: RouterType = Router();

favoritesRouter.get('/', async (req: AuthRequest, res) => {
  const userId = req.userId!;
  const limit = Math.min(Number(req.query.limit) || 30, 100);
  const offset = Math.max(Number(req.query.offset) || 0, 0);

  try {
    const { data, has_more } = await getStoreForRequest(req).listFavorites(userId, limit, offset);
    res.json({ favorites: data, has_more });
  } catch (err) {
    res.status(500).json({ code: 'INTERNAL_ERROR', message: err instanceof Error ? err.message : 'Unknown error' });
  }
});

favoritesRouter.post('/', async (req: AuthRequest, res) => {
  const userId = req.userId!;
  const { message_id } = req.body;

  if (!message_id) {
    res.status(400).json({ code: 'VALIDATION_ERROR', message: 'message_id is required' });
    return;
  }

  try {
    const result = await getStoreForRequest(req).addFavorite(userId, String(message_id));
    res.json(result);
  } catch (err) {
    res.status(500).json({ code: 'INTERNAL_ERROR', message: err instanceof Error ? err.message : 'Unknown error' });
  }
});

favoritesRouter.delete('/:id', async (req: AuthRequest, res) => {
  const userId = req.userId!;
  const id = String(req.params.id);

  try {
    await getStoreForRequest(req).removeFavorite(userId, id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ code: 'INTERNAL_ERROR', message: err instanceof Error ? err.message : 'Unknown error' });
  }
});
