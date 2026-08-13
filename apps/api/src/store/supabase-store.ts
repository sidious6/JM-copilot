import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import type {
  DataStore, PaginatedResult, ConversationRow, MessageRow,
  FavoriteWithMessage, PresetRow, AssetRow,
} from './types.js';

const supabaseAdmin = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_KEY!,
);

export class SupabaseStore implements DataStore {
  // -- conversations --

  async createConversation(id: string, userId: string, mode: string, title: string): Promise<void> {
    const { error } = await supabaseAdmin.from('conversations').insert({
      id, user_id: userId, mode, title, status: 'running',
    });
    if (error) throw new Error(error.message);
  }

  async getConversation(userId: string, id: string): Promise<ConversationRow | null> {
    const { data, error } = await supabaseAdmin
      .from('conversations').select('*')
      .eq('id', id).eq('user_id', userId).single();
    if (error || !data) return null;
    return data as ConversationRow;
  }

  async listConversations(userId: string, limit: number, offset: number, search?: string, mode?: string): Promise<PaginatedResult<ConversationRow>> {
    let query = supabaseAdmin
      .from('conversations')
      .select('id, mode, title, status, created_at, last_message_at')
      .eq('user_id', userId)
      .order('last_message_at', { ascending: false })
      .range(offset, offset + limit - 1);
    if (search) query = query.ilike('title', `%${search}%`);
    if (mode) query = query.eq('mode', mode);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return { data: (data ?? []) as ConversationRow[], has_more: (data?.length ?? 0) >= limit };
  }

  async updateConversation(id: string, updates: Partial<Pick<ConversationRow, 'status' | 'last_message_at'>>): Promise<void> {
    const { error } = await supabaseAdmin.from('conversations').update(updates).eq('id', id);
    if (error) throw new Error(error.message);
  }

  async deleteConversation(userId: string, id: string): Promise<void> {
    const { error } = await supabaseAdmin.from('conversations').delete().eq('id', id).eq('user_id', userId);
    if (error) throw new Error(error.message);
  }

  // -- messages --

  async createMessage(id: string, conversationId: string, userId: string, role: string, contentText: string, contentJson?: unknown): Promise<void> {
    const { error } = await supabaseAdmin.from('messages').insert({
      id, conversation_id: conversationId, user_id: userId, role,
      content_text: contentText, content_json: contentJson ?? null,
    });
    if (error) throw new Error(error.message);
  }

  async listMessages(conversationId: string, limit: number): Promise<PaginatedResult<MessageRow>> {
    const { data } = await supabaseAdmin
      .from('messages')
      .select('id, role, content_text, content_json, created_at')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true })
      .limit(limit);
    return { data: (data ?? []) as MessageRow[], has_more: (data?.length ?? 0) >= limit };
  }

  async getMessage(userId: string, messageId: string): Promise<MessageRow | null> {
    const { data, error } = await supabaseAdmin
      .from('messages')
      .select('id, conversation_id, user_id, role, content_text, content_json, created_at')
      .eq('id', messageId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data ?? null) as MessageRow | null;
  }

  async updateMessageContentJson(userId: string, messageId: string, contentJson: unknown): Promise<void> {
    const { data, error } = await supabaseAdmin
      .from('messages')
      .update({ content_json: contentJson })
      .eq('id', messageId)
      .eq('user_id', userId)
      .select('id');
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error('MESSAGE_NOT_FOUND');
  }

  // -- favorites --

  async addFavorite(userId: string, messageId: string): Promise<{ id: string }> {
    const { data, error } = await supabaseAdmin
      .from('favorites')
      .upsert({ user_id: userId, message_id: messageId }, { onConflict: 'user_id,message_id' })
      .select('id').single();
    if (error) throw new Error(error.message);
    return { id: data.id };
  }

  async listFavorites(userId: string, limit: number, offset: number): Promise<PaginatedResult<FavoriteWithMessage>> {
    const { data, error } = await supabaseAdmin
      .from('favorites')
      .select(`id, created_at, message:messages (id, conversation_id, role, content_text, content_json, created_at)`)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);
    if (error) throw new Error(error.message);
    return { data: (data ?? []) as unknown as FavoriteWithMessage[], has_more: (data?.length ?? 0) >= limit };
  }

  async removeFavorite(userId: string, id: string): Promise<void> {
    const { error } = await supabaseAdmin.from('favorites').delete().eq('id', id).eq('user_id', userId);
    if (error) throw new Error(error.message);
  }

  // -- presets --

  async createPreset(userId: string, name: string, mode: string, controlsJson: unknown): Promise<{ id: string }> {
    const { data, error } = await supabaseAdmin
      .from('presets')
      .insert({ user_id: userId, name, mode, controls_json: controlsJson ?? {} })
      .select('id').single();
    if (error) throw new Error(error.message);
    return { id: data.id };
  }

  async listPresets(userId: string, limit: number, offset: number): Promise<PaginatedResult<PresetRow>> {
    const { data, error } = await supabaseAdmin
      .from('presets')
      .select('id, name, mode, controls_json, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);
    if (error) throw new Error(error.message);
    return { data: (data ?? []) as PresetRow[], has_more: (data?.length ?? 0) >= limit };
  }

  async deletePreset(userId: string, id: string): Promise<void> {
    const { error } = await supabaseAdmin.from('presets').delete().eq('id', id).eq('user_id', userId);
    if (error) throw new Error(error.message);
  }

  // -- assets --

  async createAsset(asset: AssetRow): Promise<void> {
    const { error } = await supabaseAdmin.from('assets').insert({
      id: asset.id, user_id: asset.user_id, storage_bucket: 'assets',
      storage_path: asset.storage_path, mime: asset.mime,
      size_bytes: asset.size_bytes, sha256: asset.sha256,
    });
    if (error) throw new Error(error.message);
  }

  async listAssets(userId: string, limit: number, offset: number): Promise<PaginatedResult<AssetRow>> {
    const { data, error } = await supabaseAdmin
      .from('assets')
      .select('id, storage_path, mime, size_bytes, width, height, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);
    if (error) throw new Error(error.message);
    return { data: (data ?? []) as AssetRow[], has_more: (data?.length ?? 0) >= limit };
  }

  async getAsset(userId: string, id: string): Promise<AssetRow | null> {
    const { data, error } = await supabaseAdmin
      .from('assets').select('*').eq('id', id).eq('user_id', userId).single();
    if (error || !data) return null;
    return data as AssetRow;
  }

  async deleteAsset(userId: string, id: string): Promise<AssetRow | null> {
    const asset = await this.getAsset(userId, id);
    if (!asset) return null;
    await supabaseAdmin.from('assets').delete().eq('id', id).eq('user_id', userId);
    return asset;
  }

  async uploadAssetFile(storagePath: string, buffer: Buffer, contentType: string): Promise<void> {
    const { error } = await supabaseAdmin.storage
      .from('assets').upload(storagePath, buffer, { contentType, upsert: false });
    if (error) throw new Error(error.message);
  }

  async getAssetFileUrl(storagePath: string): Promise<string | null> {
    const { data } = await supabaseAdmin.storage.from('assets').createSignedUrl(storagePath, 3600);
    return data?.signedUrl ?? null;
  }

  async readAssetFileBuffer(storagePath: string): Promise<Buffer | null> {
    const { data, error } = await supabaseAdmin.storage.from('assets').download(storagePath);
    if (error || !data) return null;
    return Buffer.from(await data.arrayBuffer());
  }

  async deleteAssetFile(storagePath: string): Promise<void> {
    await supabaseAdmin.storage.from('assets').remove([storagePath]);
  }
}
