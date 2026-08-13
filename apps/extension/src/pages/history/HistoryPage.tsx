import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { getModeLabel } from '@aigc/shared';
import { fetchHistory, deleteConversation } from '@/lib/api';
import type { ConversationItem } from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';

export function HistoryPage() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modeFilter, setModeFilter] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async (reset = false) => {
    setLoading(true);
    try {
      const offset = reset ? 0 : conversations.length;
      const res = await fetchHistory(30, offset, search, modeFilter);
      setConversations(reset ? res.conversations : [...conversations, ...res.conversations]);
      setHasMore(res.has_more);
    } catch {
      toast('加载历史记录失败', 'error');
    } finally {
      setLoading(false);
    }
  }, [conversations, search, modeFilter, toast]);

  useEffect(() => {
    load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, modeFilter]);

  const handleDelete = useCallback(async (id: string) => {
    setDeleting(id);
    try {
      await deleteConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      toast('已删除', 'success');
    } catch {
      toast('删除失败', 'error');
    } finally {
      setDeleting(null);
    }
  }, [toast]);

  const formatTime = (ts: string) => {
    const d = new Date(ts);
    return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  return (
    <div className="flex flex-col h-full">
      {/* Search */}
      <div className="p-3 space-y-2">
        <input
          type="text"
          placeholder="搜索会话标题..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full px-3 py-2 text-[13px] rounded-[var(--radius-md)] placeholder:text-[var(--text-tertiary)]"
          style={{ backgroundColor: 'var(--surface-overlay)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}
        />
        <div className="flex gap-1 p-[3px] rounded-[var(--radius-md)]" style={{ backgroundColor: 'var(--surface-overlay)' }}>
          {[{ value: '', label: '全部' }, { value: 'image', label: '图片' }, { value: 'video', label: '视频' }, { value: 'canvas', label: '画布' }].map((opt) => (
            <button
              key={opt.value}
              onClick={() => setModeFilter(opt.value)}
              className="flex-1 py-1.5 text-[11px] font-medium rounded-[var(--radius-sm)]"
              style={{
                background: modeFilter === opt.value ? 'var(--theme-gradient)' : 'transparent',
                color: modeFilter === opt.value ? '#fff' : 'var(--text-secondary)',
                fontFamily: 'var(--font-display)',
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto">
        {conversations.length === 0 && !loading && (
          <div className="flex flex-col items-center justify-center h-full px-6 animate-fade-in-up" style={{ color: 'var(--text-tertiary)' }}>
            <div className="w-12 h-12 mb-3 rounded-full flex items-center justify-center animate-float" style={{ background: 'var(--theme-gradient)', opacity: 0.15 }}>
              <svg className="w-6 h-6" style={{ color: 'var(--text-tertiary)' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <p className="text-[13px] font-medium" style={{ fontFamily: 'var(--font-display)' }}>还没有创作记录</p>
            <p className="text-[11px] mt-1">开始生成你的第一个 Prompt 吧</p>
          </div>
        )}

        {conversations.map((c, idx) => (
          <div
            key={c.id}
            className="mx-3 mb-2 flex items-center gap-2 px-3 py-3 rounded-[var(--radius-md)] cursor-pointer transition-all hover:opacity-80 stagger-child"
            style={{ backgroundColor: 'var(--surface-raised)', border: '1px solid var(--border)', animationDelay: `${idx * 30}ms` }}
            onClick={() => {
              if (c.mode === 'canvas') {
                navigate(`/canvas?conversationId=${c.id}`);
              } else {
                navigate(`/conversation/${c.id}`);
              }
            }}
          >
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span
                  className="px-2 py-0.5 text-[10px] font-semibold rounded-[var(--radius-sm)] shrink-0"
                  style={{ backgroundColor: 'var(--accent-subtle)', color: 'var(--accent-text)', fontFamily: 'var(--font-display)' }}
                >
                  {getModeLabel(c.mode).zh}
                </span>
                <span
                  className="px-2 py-0.5 text-[10px] font-medium rounded-[var(--radius-sm)] shrink-0"
                  style={{
                    backgroundColor: c.status === 'finished' ? 'var(--sage-subtle)' : c.status === 'running' ? 'var(--amber-subtle)' : 'var(--rose-subtle)',
                    color: c.status === 'finished' ? 'var(--sage)' : c.status === 'running' ? 'var(--amber)' : 'var(--rose)',
                  }}
                >
                  {c.status === 'finished' ? '完成' : c.status === 'running' ? '进行中' : '失败'}
                </span>
              </div>
                <p className="text-[13px] truncate" style={{ color: 'var(--text-primary)' }}>{c.title || '无标题'}</p>
                <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-tertiary)' }}>{formatTime(c.last_message_at || c.created_at)}</p>
            </div>

            <button
              onClick={(e) => { e.stopPropagation(); handleDelete(c.id); }}
              disabled={deleting === c.id}
              className="shrink-0 px-2 py-1 text-[11px] font-medium rounded-[var(--radius-sm)] transition-colors disabled:opacity-40"
              style={{ color: 'var(--rose)' }}
            >
              {deleting === c.id ? '...' : '删除'}
            </button>
          </div>
        ))}

        {/* Load more */}
        {hasMore && (
          <button
            onClick={() => load(false)}
            disabled={loading}
            className="w-full py-3 text-[12px] font-medium disabled:opacity-40"
            style={{ color: 'var(--accent-text)' }}
          >
            {loading ? '加载中...' : '加载更多'}
          </button>
        )}

        {loading && conversations.length === 0 && (
          <div className="flex items-center justify-center py-8">
            <div className="w-5 h-5 border-2 border-t-transparent rounded-full animate-spin" style={{ borderColor: 'var(--theme-from)', borderTopColor: 'transparent' }} />
          </div>
        )}
      </div>
    </div>
  );
}
