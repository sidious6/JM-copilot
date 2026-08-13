import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useNavigate } from 'react-router-dom';
import {
  getApiKeyConfig,
  setApiKeyConfig,
  setStorageMode,
  hydrateCopilotBackendFromStorage,
  getCopilotBackendUrlSync,
  setCopilotBackendUrl,
  config,
} from '@/lib/config';
import { fetchArkServerHints, discoverAndSyncCopilotBackend } from '@/lib/api';
import { useTheme, type ThemePreference, COLOR_THEMES } from '@/contexts/ThemeContext';

const themeOptions: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
];

export function SettingsPage() {
  const { user, isAnonymous, storageMode, signOut } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const { preference, resolvedTheme, colorTheme, setThemePreference, setColorTheme } = useTheme();

  const [apiKey, setApiKey] = useState('');
  const [apiBaseUrl, setApiBaseUrl] = useState('');
  const [apiModel, setApiModel] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [copilotBackendUrl, setCopilotBackendUrlInput] = useState('');
  const [savingCopilotBackend, setSavingCopilotBackend] = useState(false);

  useEffect(() => {
    getApiKeyConfig().then((cfg) => {
      setApiKey(cfg.apiKey);
      setApiBaseUrl(cfg.apiBaseUrl);
      setApiModel(cfg.apiModel);
    });
    void (async () => {
      await hydrateCopilotBackendFromStorage();
      setCopilotBackendUrlInput(getCopilotBackendUrlSync());
    })();
  }, []);

  const handleSaveCopilotBackend = useCallback(async () => {
    setSavingCopilotBackend(true);
    try {
      await setCopilotBackendUrl(copilotBackendUrl);
      toast('Copilot 后端地址已保存（需与当前运行的 API 根地址一致）', 'success');
    } finally {
      setSavingCopilotBackend(false);
    }
  }, [copilotBackendUrl, toast]);

  const handleSaveApiConfig = useCallback(async () => {
    setSaving(true);
    await setApiKeyConfig({ apiKey, apiBaseUrl, apiModel });
    setSaving(false);
    toast('API 配置已保存', 'success');
  }, [apiKey, apiBaseUrl, apiModel, toast]);

  const handleSyncFromServer = useCallback(async () => {
    setSyncing(true);
    try {
      await discoverAndSyncCopilotBackend();
      setCopilotBackendUrlInput(getCopilotBackendUrlSync());
      const h = await fetchArkServerHints();
      setApiBaseUrl(h.base_url);
      setApiModel(h.model);
      if (h.copilot_api_base_url) {
        await setCopilotBackendUrl(h.copilot_api_base_url);
        setCopilotBackendUrlInput(getCopilotBackendUrlSync());
      }
      toast(
        h.has_server_api_key
          ? '已自动对齐 Copilot 后端并从服务器同步方舟 URL 与 Model（服务端已配置密钥时可不在此填写 Key）'
          : '已自动对齐 Copilot 后端并从服务器同步方舟 URL 与 Model',
        'success',
      );
    } catch {
      toast('同步失败，请确认本机 API 已启动；可先尝试构建时 VITE_API_BASE_URL 与 dev:api 端口一致', 'error');
    } finally {
      setSyncing(false);
    }
  }, [toast]);

  const handleCopyEnvSnippet = useCallback(() => {
    const lines = [
      '# 粘贴到项目根目录 .env（与扩展当前输入一致）',
      `ARK_API_KEY=${apiKey}`,
      `ARK_BASE_URL=${apiBaseUrl || 'https://ark.cn-beijing.volces.com/api/v3'}`,
      `ARK_MODEL=${apiModel}`,
      '# 视频分镜「生成画面」文生图接入点（与 ARK_MODEL 不同，需控制台单独创建）',
      '# ARK_IMAGE_MODEL=',
      '# 不要把真实 Key 写进 VITE_*（会打进扩展包）。推荐只在侧边栏设置里保存。',
    ];
    navigator.clipboard.writeText(lines.join('\n')).then(() => {
      toast('已复制 .env 片段，请手动保存到项目根目录 .env', 'info');
    });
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

  const sectionStyle = { backgroundColor: 'var(--surface-overlay)', border: '1px solid var(--border)' };
  const inputStyle = { backgroundColor: 'var(--surface-raised)', color: 'var(--text-primary)', border: '1px solid var(--border)' };

  return (
    <div className="p-4 space-y-4 overflow-y-auto h-full">
      <h2 className="text-[15px] font-bold" style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-display)' }}>设置</h2>

      {/* Appearance */}
      <section className="p-3 rounded-[var(--radius-md)] space-y-3" style={sectionStyle}>
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold tracking-wide" style={{ color: 'var(--text-tertiary)', fontFamily: 'var(--font-display)' }}>外观</p>
          <span
            className="text-[10px] px-2 py-0.5 rounded-full font-medium"
            style={{ backgroundColor: 'var(--accent-subtle)', color: 'var(--accent-text)' }}
          >
            {`当前：${resolvedTheme === 'dark' ? '深色' : '浅色'}`}
          </span>
        </div>
        <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
          「跟随系统」会随 macOS / Windows 深浅色变化。
        </p>
        <div className="flex gap-1 p-[3px] rounded-[var(--radius-sm)]" style={{ backgroundColor: 'var(--surface-raised)' }}>
          {themeOptions.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => void setThemePreference(opt.value)}
              className="flex-1 py-1.5 text-[11px] font-medium rounded-[var(--radius-sm)]"
              style={{
                background: preference === opt.value ? 'var(--theme-gradient)' : 'transparent',
                color: preference === opt.value ? '#fff' : 'var(--text-secondary)',
                fontFamily: 'var(--font-display)',
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Color theme selector */}
        <div className="pt-2" style={{ borderTop: '1px solid var(--border)' }}>
          <p className="text-[11px] font-semibold tracking-wide mb-2" style={{ color: 'var(--text-tertiary)', fontFamily: 'var(--font-display)' }}>主题配色</p>
          <div className="grid grid-cols-5 gap-2">
            {COLOR_THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => void setColorTheme(t.id)}
                className="flex flex-col items-center gap-1.5 py-2 rounded-[var(--radius-sm)] transition-all"
                style={{
                  backgroundColor: colorTheme === t.id ? 'var(--surface-overlay)' : 'transparent',
                  border: colorTheme === t.id ? '1px solid var(--border-strong)' : '1px solid transparent',
                }}
              >
                <div
                  className="w-6 h-6 rounded-full"
                  style={{ background: `linear-gradient(135deg, ${t.from}, ${t.to})` }}
                />
                <span className="text-[9px] font-medium leading-tight text-center" style={{ color: colorTheme === t.id ? 'var(--text-primary)' : 'var(--text-tertiary)' }}>
                  {t.label}
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Storage mode */}
      <section className="p-3 rounded-[var(--radius-md)] space-y-2" style={sectionStyle}>
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold tracking-wide" style={{ color: 'var(--text-tertiary)', fontFamily: 'var(--font-display)' }}>存储模式</p>
          <span
            className="text-[10px] px-2 py-0.5 rounded-full font-medium"
            style={{ backgroundColor: 'var(--accent-subtle)', color: 'var(--accent-text)' }}
          >
            {storageMode === 'local' ? '本地' : '云存储'}
          </span>
        </div>
        <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
          {storageMode === 'local'
            ? '数据存储在本地 SQLite，无需 Supabase。'
            : '数据存储在 Supabase 云端，支持跨设备同步。'}
        </p>
        <button
          onClick={handleSwitchMode}
          className="text-[11px] font-medium hover:opacity-70"
          style={{ color: 'var(--accent-text)' }}
        >
          切换到{storageMode === 'local' ? '云存储' : '本地'}模式
        </button>
      </section>

      {/* Copilot backend */}
      <section className="p-3 rounded-[var(--radius-md)] space-y-2" style={sectionStyle}>
        <p className="text-[11px] font-semibold tracking-wide" style={{ color: 'var(--text-tertiary)', fontFamily: 'var(--font-display)' }}>Copilot 后端地址</p>
        <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
          扩展请求会话、分镜图、素材签名 URL 时使用。构建时默认来自{' '}
          <code className="text-[10px]" style={{ color: 'var(--accent-text)' }}>VITE_API_BASE_URL</code>（当前默认 {config.API_BASE_URL}
          ）；若你改端口或部署到线上，请在此填实际 API 根地址（无末尾斜杠）。
        </p>
        <input
          type="text"
          placeholder={`例如 ${config.API_BASE_URL}`}
          value={copilotBackendUrl}
          onChange={(e) => setCopilotBackendUrlInput(e.target.value)}
          className="w-full px-3 py-2 text-[12px] rounded-[var(--radius-sm)] font-mono placeholder:text-[var(--text-tertiary)]"
          style={inputStyle}
        />
        <button
          type="button"
          onClick={() => void handleSaveCopilotBackend()}
          disabled={savingCopilotBackend}
          className="btn-gradient w-full py-2 text-[12px] rounded-[var(--radius-sm)] disabled:opacity-50"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {savingCopilotBackend ? '保存中...' : '保存 Copilot 后端地址'}
        </button>
      </section>

      {/* API config */}
      <section className="p-3 rounded-[var(--radius-md)] space-y-2" style={sectionStyle}>
        <p className="text-[11px] font-semibold tracking-wide" style={{ color: 'var(--text-tertiary)', fontFamily: 'var(--font-display)' }}>API 配置</p>
        <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
          密钥只存在本机扩展存储，不会打进安装包。也可使用本机 Ollama，无需云端 Key。
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setApiBaseUrl('https://ark.cn-beijing.volces.com/api/v3');
              if (apiKey === 'ollama') setApiKey('');
            }}
            className="flex-1 py-1.5 text-[11px] font-medium rounded-[var(--radius-sm)]"
            style={{ color: 'var(--text-secondary)', border: '1px solid var(--border)' }}
          >
            火山方舟
          </button>
          <button
            type="button"
            onClick={() => {
              setApiKey((k) => (k && k !== 'ollama' ? k : 'ollama'));
              setApiBaseUrl('http://127.0.0.1:11434/v1');
              setApiModel((m) => (m && !m.startsWith('ep-') ? m : 'llama3.1'));
            }}
            className="flex-1 py-1.5 text-[11px] font-medium rounded-[var(--radius-sm)]"
            style={{ color: 'var(--accent-text)', border: '1px solid var(--border)' }}
          >
            Ollama 预设
          </button>
        </div>
        <div className="space-y-2">
          <div className="relative">
            <input
              type={showKey ? 'text' : 'password'}
              placeholder="API Key"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              className="w-full px-3 py-2 text-[12px] pr-12 rounded-[var(--radius-sm)] placeholder:text-[var(--text-tertiary)]"
              style={inputStyle}
            />
            <button
              onClick={() => setShowKey(!showKey)}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-medium hover:opacity-70"
              style={{ color: 'var(--text-secondary)' }}
            >
              {showKey ? '隐藏' : '显示'}
            </button>
          </div>
          <input
            type="text"
            placeholder="API Base URL (留空使用默认)"
            value={apiBaseUrl}
            onChange={(e) => setApiBaseUrl(e.target.value)}
            className="w-full px-3 py-2 text-[12px] rounded-[var(--radius-sm)] placeholder:text-[var(--text-tertiary)]"
            style={inputStyle}
          />
          <input
            type="text"
            placeholder="Model ID（方舟 ep-xxx，或 Ollama 如 llama3.1）"
            value={apiModel}
            onChange={(e) => setApiModel(e.target.value)}
            className="w-full px-3 py-2 text-[12px] rounded-[var(--radius-sm)] placeholder:text-[var(--text-tertiary)]"
            style={inputStyle}
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleSyncFromServer}
              disabled={syncing}
              className="py-2 text-[11px] font-semibold rounded-[var(--radius-sm)] disabled:opacity-50"
              style={{ color: 'var(--accent-text)', border: '1px solid var(--border)', fontFamily: 'var(--font-display)' }}
            >
              {syncing ? '同步中...' : '从服务器同步'}
            </button>
            <button
              type="button"
              onClick={handleCopyEnvSnippet}
              className="py-2 text-[11px] font-medium rounded-[var(--radius-sm)]"
              style={{ color: 'var(--text-secondary)', border: '1px solid var(--border)' }}
            >
              复制 .env 片段
            </button>
          </div>
          <button
            onClick={handleSaveApiConfig}
            disabled={saving}
            className="btn-gradient w-full py-2 text-[12px] rounded-[var(--radius-sm)] disabled:opacity-50"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {saving ? '保存中...' : '保存 API 配置'}
          </button>
          <p className="text-[10px] leading-relaxed" style={{ color: 'var(--text-tertiary)' }}>
            推荐只在本页保存 Key，不必改 .env。改服务端 .env 并重启 API 后，可用「从服务器同步」拉取 URL/Model。
            API Key 不会从服务器拉回。Ollama 预设会填入 http://127.0.0.1:11434/v1，请先在本机 ollama pull 对应模型。
          </p>
        </div>
      </section>

      {/* Account info */}
      <section className="p-3 rounded-[var(--radius-md)] space-y-1" style={sectionStyle}>
        <p className="text-[11px] font-semibold tracking-wide" style={{ color: 'var(--text-tertiary)', fontFamily: 'var(--font-display)' }}>当前账户</p>
        {storageMode === 'local' ? (
          <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>本地用户</p>
        ) : isAnonymous ? (
          <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>游客模式</p>
        ) : (
          <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>{user?.email ?? '-'}</p>
        )}
        <p className="text-[10px] break-all" style={{ color: 'var(--text-tertiary)' }}>ID: {user?.id ?? '-'}</p>
      </section>

      {/* Sign out */}
      {storageMode === 'cloud' && (
        <button
          onClick={handleSignOut}
          className="w-full py-2.5 text-[13px] font-medium rounded-[var(--radius-md)]"
          style={{ color: 'var(--rose)', border: '1px solid var(--border)' }}
        >
          退出登录
        </button>
      )}
    </div>
  );
}
