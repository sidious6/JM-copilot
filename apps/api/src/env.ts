import { config } from 'dotenv';
import { resolve } from 'path';
import { fileURLToPath } from 'url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
config({ path: resolve(__dirname, '../../../.env') });

const hasSupabase = process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY;
const hasArk = process.env.ARK_API_KEY && process.env.ARK_BASE_URL && process.env.ARK_MODEL;

if (hasSupabase) {
  console.log('[env] Cloud mode: Supabase configured');
} else {
  console.log('[env] Local mode: using SQLite (no Supabase configured)');
}

if (hasArk) {
  console.log('[env] API Key configured in .env');
} else {
  console.log('[env] No API Key in .env, expecting key from extension settings');
}
