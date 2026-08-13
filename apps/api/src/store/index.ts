import type { DataStore } from './types.js';

let _sqliteStore: DataStore | null = null;
let _supabaseStore: DataStore | null = null;
let _hasSupabase = false;

export function hasSupabaseConfig(): boolean {
  return _hasSupabase;
}

export function isRequestLocal(req: { headers: Record<string, unknown> }): boolean {
  const mode = req.headers['x-storage-mode'];
  if (mode === 'local') return true;
  if (mode === 'cloud' && _hasSupabase) return false;
  return !_hasSupabase;
}

export function getStoreForRequest(req: { headers: Record<string, unknown> }): DataStore {
  if (isRequestLocal(req)) {
    if (!_sqliteStore) throw new Error('SQLite store not initialized.');
    return _sqliteStore;
  }
  if (!_supabaseStore) throw new Error('Supabase store not initialized.');
  return _supabaseStore;
}

// backward compat: default store (used by generation service etc.)
export function getStore(): DataStore {
  return _sqliteStore ?? _supabaseStore!;
}

export async function initStore(): Promise<void> {
  // SQLite is always available
  const { SqliteStore } = await import('./sqlite-store.js');
  _sqliteStore = await SqliteStore.create();
  console.log('[store] Initialized: SQLite / sql.js (always available)');

  // Supabase is optional
  _hasSupabase = !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY);
  if (_hasSupabase) {
    const { SupabaseStore } = await import('./supabase-store.js');
    _supabaseStore = new SupabaseStore();
    console.log('[store] Initialized: Supabase (cloud available)');
  }
}

export type { DataStore } from './types.js';
