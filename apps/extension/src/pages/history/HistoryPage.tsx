import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { MODE_LABELS } from '@aigc/shared';
import { fetchHistory, deleteConversation } from '@/lib/api';
import type { ConversationItem } from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';

export function HistoryPage() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async (reset = false) => {
    setLoading(true);
    try {
      const offset = reset ? 0 : conversations.length;
      const res = await fetchHistory(30, offset, search);
      setConversations(reset ? res.conversations : [...conversations, ...res.conversations]);
      setHasMore(res.has_more);
    } catch {
      toast('加载历史记录失败', 'error');
    } finally {
      setLoading(false);
    }
  }, [conversations, search, toast]);

  useEffect(() => {
    load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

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
      {/* 搜索栏 */}
      <div className="p-3">
        <input
          type="text"
          placeholder="搜索会话标题..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0061FF]/30 focus:border-[#0061FF] transition-all"
        />
      </div>

      {/* 列表 */}
      <div className="flex-1 overflow-y-auto">
        {conversations.length === 0 && !loading && (
          <div className="flex flex-col items-center justify-center h-full text-gray-400">
            <p className="text-sm">暂无历史记录</p>
          </div>
        )}

        {conversations.map((c) => (
          <div
            key={c.id}
            className="mx-3 mb-2 flex items-center gap-2 px-3 py-3 rounded-xl bg-white shadow-[0_1px_4px_rgba(0,97,255,0.06)] hover:shadow-md transition-all cursor-pointer"
            onClick={() => navigate(`/conversation/${c.id}`)}
          >
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-gradient-to-r from-[#0061FF]/10 to-[#60EFFF]/10 text-[#0061FF] shrink-0">
                  {MODE_LABELS[c.mode]?.zh ?? c.mode}
                </span>
                <span className={`px-1.5 py-0.5 text-[10px] rounded shrink-0 ${
                  c.status === 'finished' ? 'bg-green-100 text-green-600' :
                  c.status === 'running' ? 'bg-amber-100 text-amber-600' :
                  'bg-red-100 text-red-600'
                }`}>
                  {c.status === 'finished' ? '完成' : c.status === 'running' ? '进行中' : '失败'}
                </span>
              </div>
              <p className="text-sm text-[#0f172a] truncate">{c.title || '无标题'}</p>
              <p className="text-xs text-[#94a3b8] mt-0.5">{formatTime(c.last_message_at || c.created_at)}</p>
            </div>

            <button
              onClick={(e) => { e.stopPropagation(); handleDelete(c.id); }}
              disabled={deleting === c.id}
              className="shrink-0 px-2 py-1 text-xs text-red-500 hover:bg-red-50 rounded transition-colors disabled:opacity-40"
            >
              {deleting === c.id ? '...' : '删除'}
            </button>
          </div>
        ))}

        {/* 加载更多 */}
        {hasMore && (
          <button
            onClick={() => load(false)}
            disabled={loading}
            className="w-full py-3 text-xs text-[#0061FF] hover:bg-blue-50 disabled:opacity-40"
          >
            {loading ? '加载中...' : '加载更多'}
          </button>
        )}

        {loading && conversations.length === 0 && (
          <div className="flex items-center justify-center py-8">
            <div className="w-5 h-5 border-2 border-[#0061FF] border-t-transparent rounded-full animate-spin" />
          </div>
        )}
      </div>
    </div>
  );
}
