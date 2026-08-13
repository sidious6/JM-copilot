export interface PaginatedResult<T> {
  data: T[];
  has_more: boolean;
}

export interface ConversationRow {
  id: string;
  user_id: string;
  mode: string;
  title: string;
  status: string;
  created_at: string;
  last_message_at: string;
}

export interface MessageRow {
  id: string;
  conversation_id: string;
  user_id?: string;
  role: string;
  content_text: string;
  content_json: unknown;
  created_at: string;
}

export interface FavoriteRow {
  id: string;
  user_id: string;
  message_id: string;
  created_at: string;
}

export interface FavoriteWithMessage {
  id: string;
  created_at: string;
  message: {
    id: string;
    conversation_id: string;
    role: string;
    content_text: string;
    content_json: unknown;
    created_at: string;
  } | null;
}

export interface PresetRow {
  id: string;
  user_id: string;
  name: string;
  mode: string;
  controls_json: unknown;
  created_at: string;
}

export interface AssetRow {
  id: string;
  user_id: string;
  storage_path: string;
  mime: string;
  size_bytes: number;
  sha256: string;
  width: number | null;
  height: number | null;
  created_at: string;
}

export interface DataStore {
  createConversation(id: string, userId: string, mode: string, title: string): Promise<void>;
  getConversation(userId: string, id: string): Promise<ConversationRow | null>;
  listConversations(userId: string, limit: number, offset: number, search?: string, mode?: string): Promise<PaginatedResult<ConversationRow>>;
  updateConversation(id: string, updates: Partial<Pick<ConversationRow, 'status' | 'last_message_at'>>): Promise<void>;
  deleteConversation(userId: string, id: string): Promise<void>;

  createMessage(id: string, conversationId: string, userId: string, role: string, contentText: string, contentJson?: unknown): Promise<void>;
  listMessages(conversationId: string, limit: number): Promise<PaginatedResult<MessageRow>>;
  getMessage(userId: string, messageId: string): Promise<MessageRow | null>;
  updateMessageContentJson(userId: string, messageId: string, contentJson: unknown): Promise<void>;

  addFavorite(userId: string, messageId: string): Promise<{ id: string }>;
  listFavorites(userId: string, limit: number, offset: number): Promise<PaginatedResult<FavoriteWithMessage>>;
  removeFavorite(userId: string, id: string): Promise<void>;

  createPreset(userId: string, name: string, mode: string, controlsJson: unknown): Promise<{ id: string }>;
  listPresets(userId: string, limit: number, offset: number): Promise<PaginatedResult<PresetRow>>;
  deletePreset(userId: string, id: string): Promise<void>;

  createAsset(asset: AssetRow): Promise<void>;
  listAssets(userId: string, limit: number, offset: number): Promise<PaginatedResult<AssetRow>>;
  getAsset(userId: string, id: string): Promise<AssetRow | null>;
  deleteAsset(userId: string, id: string): Promise<AssetRow | null>;

  uploadAssetFile(storagePath: string, buffer: Buffer, contentType: string): Promise<void>;
  getAssetFileUrl(storagePath: string): Promise<string | null>;
  readAssetFileBuffer(storagePath: string): Promise<Buffer | null>;
  deleteAssetFile(storagePath: string): Promise<void>;
}
