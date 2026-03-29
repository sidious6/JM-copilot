import type { Request, Response, NextFunction } from 'express';
import { createClient } from '@supabase/supabase-js';
import { isRequestLocal, hasSupabaseConfig } from '../store/index.js';
import { logger } from '../lib/logger.js';

export interface AuthRequest extends Request {
  userId?: string;
}

export async function authMiddleware(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  if (isRequestLocal(req)) {
    req.userId = 'local-user';
    next();
    return;
  }

  if (!hasSupabaseConfig()) {
    req.userId = 'local-user';
    next();
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ code: 'AUTH_INVALID', message: 'Missing or invalid token' });
    return;
  }

  const token = authHeader.slice(7);

  try {
    const supabase = createClient(
      process.env.SUPABASE_URL!,
      process.env.SUPABASE_ANON_KEY!,
      { global: { headers: { Authorization: `Bearer ${token}` } } },
    );

    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) {
      logger.warn({ error }, 'Token verification failed');
      res.status(401).json({ code: 'AUTH_INVALID', message: 'Token expired or invalid' });
      return;
    }

    req.userId = data.user.id;
    next();
  } catch (err) {
    logger.warn({ err }, 'Auth middleware error');
    res.status(401).json({ code: 'AUTH_INVALID', message: 'Token expired or invalid' });
  }
}
