import { NavLink, Outlet } from 'react-router-dom';
import { AuthGuard } from '@/components/AuthGuard';

const navItems = [
  { to: '/generate', label: '生成' },
  { to: '/history', label: '历史' },
  { to: '/favorites', label: '收藏' },
  { to: '/presets', label: '预设' },
  { to: '/settings', label: '设置' },
];

export function Layout() {
  return (
    <AuthGuard>
        <div className="flex flex-col h-screen bg-[#f0f4ff]">
        <main className="flex-1 overflow-y-auto px-2 pt-2">
          <div className="h-full rounded-2xl bg-white shadow-[0_1px_4px_rgba(0,97,255,0.06)] overflow-hidden">
            <Outlet />
          </div>
        </main>

        <nav className="mx-2 my-2 grid grid-cols-5 gap-1 rounded-2xl bg-white p-1 shadow-[0_1px_4px_rgba(0,97,255,0.06)]">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `py-2 text-center text-xs rounded-xl transition-all duration-200 ${
                  isActive
                    ? 'bg-gradient-to-r from-[#0061FF] to-[#60EFFF] text-white font-medium shadow-sm'
                    : 'text-[#64748b] hover:bg-[#f0f4ff] hover:text-[#0f172a]'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </div>
    </AuthGuard>
  );
}
