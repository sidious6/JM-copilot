import { Router } from 'express';
import type { Router as RouterType } from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { getStoreForRequest } from '../store/index.js';

export const presetsRouter: RouterType = Router();

presetsRouter.get('/', async (req: AuthRequest, res) => {
  const userId = req.userId!;
  const limit = Math.min(Number(req.query.limit) || 50, 100);
  const offset = Math.max(Number(req.query.offset) || 0, 0);

  try {
    const { data, has_more } = await getStoreForRequest(req).listPresets(userId, limit, offset);
    res.json({ presets: data, has_more });
  } catch (err) {
    res.status(500).json({ code: 'INTERNAL_ERROR', message: err instanceof Error ? err.message : 'Unknown error' });
  }
});

presetsRouter.post('/', async (req: AuthRequest, res) => {
  const userId = req.userId!;
  const { name, mode, controls_json } = req.body;

  if (!name || typeof name !== 'string' || !name.trim()) {
    res.status(400).json({ code: 'VALIDATION_ERROR', message: 'name is required' });
    return;
  }

  const validModes = ['text2img', 'img2img', 'text2video', 'img2video'];
  if (!mode || !validModes.includes(mode)) {
    res.status(400).json({ code: 'VALIDATION_ERROR', message: 'Invalid mode' });
    return;
  }

  try {
    const result = await getStoreForRequest(req).createPreset(userId, name.trim(), mode, controls_json ?? {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ code: 'INTERNAL_ERROR', message: err instanceof Error ? err.message : 'Unknown error' });
  }
});

presetsRouter.delete('/:id', async (req: AuthRequest, res) => {
  const userId = req.userId!;
  const id = String(req.params.id);

  try {
    await getStoreForRequest(req).deletePreset(userId, id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ code: 'INTERNAL_ERROR', message: err instanceof Error ? err.message : 'Unknown error' });
  }
});
