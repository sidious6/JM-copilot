import crypto from 'crypto';
import { mkdirSync, writeFileSync, readFileSync, unlinkSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import type {
  DataStore, PaginatedResult, ConversationRow, MessageRow,
  FavoriteWithMessage, PresetRow, AssetRow,
} from './types.js';
import { openDatabase, type CompatDatabase } from './sqljs-compat.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const DATA_DIR = join(__dirname, '../../../../data');
const DB_PATH = join(DATA_DIR, 'copilot.db');
const ASSETS_DIR = join(DATA_DIR, 'assets');

function ensureDirs() {
  mkdirSync(DATA_DIR, { recursive: true });
  mkdirSync(ASSETS_DIR, { recursive: true });
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  title TEXT DEFAULT '',
  status TEXT DEFAULT 'running',
  created_at TEXT DEFAULT (datetime('now')),
  last_message_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  content_text TEXT DEFAULT '',
  content_json TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS favorites (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(user_id, message_id)
);
CREATE TABLE IF NOT EXISTS presets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  mode TEXT NOT NULL,
  controls_json TEXT DEFAULT '{}',
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  mime TEXT NOT NULL,
  size_bytes INTEGER DEFAULT 0,
  sha256 TEXT DEFAULT '',
  width INTEGER,
  height INTEGER,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_conv_user ON conversations(user_id, last_message_at);
CREATE INDEX IF NOT EXISTS idx_msg_conv ON messages(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_fav_user ON favorites(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_preset_user ON presets(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_asset_user ON assets(user_id, created_at);
`;

export class SqliteStore implements DataStore {
  private db: CompatDatabase;

  private constructor(db: CompatDatabase) {
    this.db = db;
  }

  static async create(): Promise<SqliteStore> {
    ensureDirs();
    const db = await openDatabase(DB_PATH);
    db.pragma('foreign_keys = ON');
    db.exec(SCHEMA);
    return new SqliteStore(db);
  }

  // -- conversations --

  async createConversation(id: string, userId: string, mode: string, title: string): Promise<void> {
    this.db.prepare(
      'INSERT INTO conversations (id, user_id, mode, title) VALUES (?, ?, ?, ?)',
    ).run(id, userId, mode, title);
  }

  async getConversation(userId: string, id: string): Promise<ConversationRow | null> {
    return (this.db.prepare(
      'SELECT * FROM conversations WHERE id = ? AND user_id = ?',
    ).get(id, userId) as ConversationRow | undefined) ?? null;
  }

  async listConversations(userId: string, limit: number, offset: number, search?: string, mode?: string): Promise<PaginatedResult<ConversationRow>> {
    let sql = 'SELECT * FROM conversations WHERE user_id = ?';
    const params: unknown[] = [userId];
    if (search) {
      sql += ' AND title LIKE ?';
      params.push(`%${search}%`);
    }
    if (mode) {
      sql += ' AND mode = ?';
      params.push(mode);
    }
    sql += ' ORDER BY last_message_at DESC LIMIT ? OFFSET ?';
    params.push(limit, offset);
    const data = this.db.prepare(sql).all(...params) as ConversationRow[];
    return { data, has_more: data.length >= limit };
  }

  async updateConversation(id: string, updates: Partial<Pick<ConversationRow, 'status' | 'last_message_at'>>): Promise<void> {
    const sets: string[] = [];
    const vals: unknown[] = [];
    if (updates.status !== undefined) { sets.push('status = ?'); vals.push(updates.status); }
    if (updates.last_message_at !== undefined) { sets.push('last_message_at = ?'); vals.push(updates.last_message_at); }
    if (sets.length === 0) return;
    vals.push(id);
    this.db.prepare(`UPDATE conversations SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
  }

  async deleteConversation(userId: string, id: string): Promise<void> {
    this.db.prepare('DELETE FROM conversations WHERE id = ? AND user_id = ?').run(id, userId);
  }

  // -- messages --

  async createMessage(id: string, conversationId: string, userId: string, role: string, contentText: string, contentJson?: unknown): Promise<void> {
    this.db.prepare(
      'INSERT INTO messages (id, conversation_id, user_id, role, content_text, content_json) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(id, conversationId, userId, role, contentText, contentJson ? JSON.stringify(contentJson) : null);
  }

  async listMessages(conversationId: string, limit: number): Promise<PaginatedResult<MessageRow>> {
    const data = this.db.prepare(
      'SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC LIMIT ?',
    ).all(conversationId, limit) as MessageRow[];
    const parsed = data.map(m => ({
      ...m,
      content_json: m.content_json ? JSON.parse(m.content_json as string) : null,
    }));
    return { data: parsed, has_more: data.length >= limit };
  }

  async getMessage(userId: string, messageId: string): Promise<MessageRow | null> {
    const row = this.db.prepare(
      'SELECT * FROM messages WHERE id = ? AND user_id = ?',
    ).get(messageId, userId) as MessageRow | undefined;
    if (!row) return null;
    return {
      ...row,
      content_json: row.content_json ? JSON.parse(row.content_json as string) : null,
    };
  }

  async updateMessageContentJson(userId: string, messageId: string, contentJson: unknown): Promise<void> {
    const r = this.db.prepare(
      'UPDATE messages SET content_json = ? WHERE id = ? AND user_id = ?',
    ).run(JSON.stringify(contentJson), messageId, userId);
    if (r.changes === 0) throw new Error('MESSAGE_NOT_FOUND');
  }

  // -- favorites --

  async addFavorite(userId: string, messageId: string): Promise<{ id: string }> {
    const id = crypto.randomUUID();
    const existing = this.db.prepare(
      'SELECT id FROM favorites WHERE user_id = ? AND message_id = ?',
    ).get(userId, messageId) as { id: string } | undefined;
    if (existing) return { id: existing.id };
    this.db.prepare(
      'INSERT INTO favorites (id, user_id, message_id) VALUES (?, ?, ?)',
    ).run(id, userId, messageId);
    return { id };
  }

  async listFavorites(userId: string, limit: number, offset: number): Promise<PaginatedResult<FavoriteWithMessage>> {
    const rows = this.db.prepare(`
      SELECT f.id, f.created_at,
        m.id AS m_id, m.conversation_id AS m_conversation_id, m.role AS m_role,
        m.content_text AS m_content_text, m.content_json AS m_content_json, m.created_at AS m_created_at
      FROM favorites f
      LEFT JOIN messages m ON f.message_id = m.id
      WHERE f.user_id = ?
      ORDER BY f.created_at DESC
      LIMIT ? OFFSET ?
    `).all(userId, limit, offset) as Record<string, unknown>[];

    const data: FavoriteWithMessage[] = rows.map(r => ({
      id: r.id as string,
      created_at: r.created_at as string,
      message: r.m_id ? {
        id: r.m_id as string,
        conversation_id: r.m_conversation_id as string,
        role: r.m_role as string,
        content_text: r.m_content_text as string,
        content_json: r.m_content_json ? JSON.parse(r.m_content_json as string) : null,
        created_at: r.m_created_at as string,
      } : null,
    }));
    return { data, has_more: rows.length >= limit };
  }

  async removeFavorite(userId: string, id: string): Promise<void> {
    this.db.prepare('DELETE FROM favorites WHERE id = ? AND user_id = ?').run(id, userId);
  }

  // -- presets --

  async createPreset(userId: string, name: string, mode: string, controlsJson: unknown): Promise<{ id: string }> {
    const id = crypto.randomUUID();
    this.db.prepare(
      'INSERT INTO presets (id, user_id, name, mode, controls_json) VALUES (?, ?, ?, ?, ?)',
    ).run(id, userId, name, mode, JSON.stringify(controlsJson));
    return { id };
  }

  async listPresets(userId: string, limit: number, offset: number): Promise<PaginatedResult<PresetRow>> {
    const data = this.db.prepare(
      'SELECT * FROM presets WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?',
    ).all(userId, limit, offset) as PresetRow[];
    const parsed = data.map(p => ({
      ...p,
      controls_json: p.controls_json ? JSON.parse(p.controls_json as string) : {},
    }));
    return { data: parsed, has_more: data.length >= limit };
  }

  async deletePreset(userId: string, id: string): Promise<void> {
    this.db.prepare('DELETE FROM presets WHERE id = ? AND user_id = ?').run(id, userId);
  }

  // -- assets --

  async createAsset(asset: AssetRow): Promise<void> {
    this.db.prepare(
      'INSERT INTO assets (id, user_id, storage_path, mime, size_bytes, sha256, width, height) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(asset.id, asset.user_id, asset.storage_path, asset.mime, asset.size_bytes, asset.sha256, asset.width, asset.height);
  }

  async listAssets(userId: string, limit: number, offset: number): Promise<PaginatedResult<AssetRow>> {
    const data = this.db.prepare(
      'SELECT * FROM assets WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?',
    ).all(userId, limit, offset) as AssetRow[];
    return { data, has_more: data.length >= limit };
  }

  async getAsset(userId: string, id: string): Promise<AssetRow | null> {
    return (this.db.prepare(
      'SELECT * FROM assets WHERE id = ? AND user_id = ?',
    ).get(id, userId) as AssetRow | undefined) ?? null;
  }

  async deleteAsset(userId: string, id: string): Promise<AssetRow | null> {
    const asset = await this.getAsset(userId, id);
    if (!asset) return null;
    this.db.prepare('DELETE FROM assets WHERE id = ? AND user_id = ?').run(id, userId);
    return asset;
  }

  async uploadAssetFile(storagePath: string, buffer: Buffer, _contentType: string): Promise<void> {
    const fullPath = join(ASSETS_DIR, storagePath);
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, buffer);
  }

  async getAssetFileUrl(storagePath: string): Promise<string | null> {
    const fullPath = join(ASSETS_DIR, storagePath);
    if (!existsSync(fullPath)) return null;
    return `/v1/assets/file/${storagePath}`;
  }

  async readAssetFileBuffer(storagePath: string): Promise<Buffer | null> {
    const fullPath = join(ASSETS_DIR, storagePath);
    if (!existsSync(fullPath)) return null;
    try {
      return readFileSync(fullPath);
    } catch {
      return null;
    }
  }

  async deleteAssetFile(storagePath: string): Promise<void> {
    const fullPath = join(ASSETS_DIR, storagePath);
    if (existsSync(fullPath)) unlinkSync(fullPath);
  }
}
