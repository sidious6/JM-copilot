import { createClient } from '@supabase/supabase-js';

// env vars are validated in env.ts at startup
export const supabaseAdmin = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_KEY!,
);
