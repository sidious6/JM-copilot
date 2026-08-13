// 应用外壳: 导航栏 + 内容区 + 状态提示
import { useState, useEffect } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { AuthGuard } from '@/components/AuthGuard';
import { useGeneration } from '@/contexts/GenerationContext';

const navItems = [
  { to: '/generate', label: '生成' },
  { to: '/history', label: '历史' },
  { to: '/favorites', label: '收藏' },
  { to: '/presets', label: '预设' },
  { to: '/settings', label: '设置' },
];

export function Layout() {
  const [selectorWarning, setSelectorWarning] = useState(false);
  const { disconnected } = useGeneration();

  useEffect(() => {
    const listener = (message: { action?: string; payload?: unknown }) => {
      if (message.action === 'SELECTOR_HEALTH') {
        const p = message.payload as { healthy?: boolean } | undefined;
        if (p && !p.healthy) setSelectorWarning(true);
      }
    };
    chrome.runtime?.onMessage?.addListener(listener);
    return () => { chrome.runtime?.onMessage?.removeListener(listener); };
  }, []);

  return (
    <AuthGuard>
      <div className="flex flex-col h-screen" style={{ backgroundColor: 'var(--surface-base)' }}>

        {selectorWarning && (
          <div
            className="mx-2 mt-2 px-3 py-2 text-[11px] rounded-[var(--radius-md)] flex items-center justify-between animate-fade-in"
            style={{ backgroundColor: 'var(--amber-subtle)', color: 'var(--amber)' }}
          >
            <span>Jimeng page structure may have changed; some features may not work</span>
            <button
              onClick={() => setSelectorWarning(false)}
              className="ml-2 hover:opacity-70"
              style={{ color: 'var(--amber)' }}
            >
              x
            </button>
          </div>
        )}

        {disconnected && (
          <div
            className="mx-2 mt-2 px-3 py-2 text-[11px] rounded-[var(--radius-md)] animate-fade-in"
            style={{ backgroundColor: 'var(--rose-subtle)', color: 'var(--rose)' }}
          >
            connection lost, reconnecting...
          </div>
        )}

        <main className="flex-1 overflow-y-auto px-2 pt-2">
          <div
            className="h-full overflow-hidden rounded-[var(--radius-lg)]"
            style={{ backgroundColor: 'var(--surface-raised)', boxShadow: '0 1px 3px oklch(0.14 0.008 55 / 0.06)' }}
          >
            <Outlet />
          </div>
        </main>

        <nav
          className="mx-2 my-2 relative grid grid-cols-5 gap-[3px] p-[3px] rounded-[var(--radius-lg)]"
          style={{ backgroundColor: 'var(--surface-raised)', boxShadow: '0 1px 3px oklch(0.14 0.008 55 / 0.06)' }}
        >
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `relative z-10 py-2 text-center text-[12px] font-medium rounded-[var(--radius-md)] transition-all duration-200 ${
                  isActive ? 'font-semibold' : ''
                }`
              }
              style={({ isActive }) => ({
                background: isActive ? 'var(--theme-gradient)' : 'transparent',
                color: isActive ? '#fff' : 'var(--text-secondary)',
                fontFamily: 'var(--font-display)',
              })}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </div>
    </AuthGuard>
  );
}
