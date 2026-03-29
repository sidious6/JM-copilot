import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useNavigate } from 'react-router-dom';
import { getApiKeyConfig, setApiKeyConfig, setStorageMode } from '@/lib/config';

export function SettingsPage() {
  const { user, isAnonymous, storageMode, signOut } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [apiKey, setApiKey] = useState('');
  const [apiBaseUrl, setApiBaseUrl] = useState('');
  const [apiModel, setApiModel] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getApiKeyConfig().then((cfg) => {
      setApiKey(cfg.apiKey);
      setApiBaseUrl(cfg.apiBaseUrl);
      setApiModel(cfg.apiModel);
    });
  }, []);

  const handleSaveApiConfig = useCallback(async () => {
    setSaving(true);
    await setApiKeyConfig({ apiKey, apiBaseUrl, apiModel });
    setSaving(false);
    toast('API 配置已保存', 'success');
  }, [apiKey, apiBaseUrl, apiModel, toast]);

  const handleSignOut = async () => {
    await signOut();
    toast('已退出登录', 'info');
    navigate('/login', { replace: true });
  };

  const handleSwitchMode = async () => {
    const newMode = storageMode === 'local' ? 'cloud' : 'local';
    await setStorageMode(newMode);
    window.location.reload();
  };

  return (
    <div className="p-4 space-y-4">
      <h2 className="text-base font-medium text-[#0f172a]">设置</h2>

      {/* 存储模式 */}
      <section className="p-3 bg-[#f0f4ff] rounded-lg space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-xs text-[#94a3b8]">存储模式</p>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#0061FF]/10 text-[#0061FF] font-medium">
            {storageMode === 'local' ? '本地' : '云存储'}
          </span>
        </div>
        <p className="text-[11px] text-[#64748b]">
          {storageMode === 'local'
            ? '数据存储在本地 SQLite，无需 Supabase。'
            : '数据存储在 Supabase 云端，支持跨设备同步。'}
        </p>
        <button onClick={handleSwitchMode}
          className="text-[11px] text-[#0061FF] hover:underline">
          切换到{storageMode === 'local' ? '云存储' : '本地'}模式
        </button>
      </section>

      {/* API Key 配置 */}
      <section className="p-3 bg-[#f0f4ff] rounded-lg space-y-2">
        <p className="text-xs text-[#94a3b8]">API 配置</p>
        <div className="space-y-2">
          <div className="relative">
            <input
              type={showKey ? 'text' : 'password'}
              placeholder="API Key"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-gray-200 rounded-lg pr-12 focus:outline-none focus:ring-1 focus:ring-[#0061FF]/30"
            />
            <button onClick={() => setShowKey(!showKey)}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-[#64748b] hover:text-[#0061FF]">
              {showKey ? '隐藏' : '显示'}
            </button>
          </div>
          <input
            type="text"
            placeholder="API Base URL (留空使用默认)"
            value={apiBaseUrl}
            onChange={(e) => setApiBaseUrl(e.target.value)}
            className="w-full px-3 py-1.5 text-xs border border-gray-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#0061FF]/30"
          />
          <input
            type="text"
            placeholder="Model ID (如: ep-xxx)"
            value={apiModel}
            onChange={(e) => setApiModel(e.target.value)}
            className="w-full px-3 py-1.5 text-xs border border-gray-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#0061FF]/30"
          />
          <button onClick={handleSaveApiConfig} disabled={saving}
            className="w-full py-1.5 text-xs font-medium text-white bg-gradient-to-r from-[#0061FF] to-[#60EFFF] rounded-lg disabled:opacity-50">
            {saving ? '保存中...' : '保存 API 配置'}
          </button>
          <p className="text-[10px] text-[#94a3b8]">
            此处配置的 API Key 优先于 .env 文件中的配置
          </p>
        </div>
      </section>

      {/* 用户信息 */}
      <section className="p-3 bg-[#f0f4ff] rounded-lg space-y-1">
        <p className="text-xs text-[#94a3b8]">当前账户</p>
        {storageMode === 'local' ? (
          <p className="text-sm text-[#64748b]">本地用户</p>
        ) : isAnonymous ? (
          <p className="text-sm text-[#64748b]">游客模式</p>
        ) : (
          <p className="text-sm text-[#64748b]">{user?.email ?? '-'}</p>
        )}
        <p className="text-[10px] text-[#94a3b8] break-all">ID: {user?.id ?? '-'}</p>
      </section>

      {/* 退出 */}
      {storageMode === 'cloud' && (
        <button
          onClick={handleSignOut}
          className="w-full py-2 text-sm text-[#f5576c] border border-[#f5576c]/20 rounded-lg hover:bg-red-50 transition-all"
        >
          退出登录
        </button>
      )}
    </div>
  );
}
