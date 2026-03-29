import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { setStorageMode, type StorageMode } from '@/lib/config';

type Tab = 'login' | 'register';

export function LoginPage() {
  const { signInWithEmail, signUpWithEmail, signInAnonymously, storageMode } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState<'mode-select' | 'cloud-login'>(
    storageMode === 'cloud' ? 'cloud-login' : 'mode-select',
  );
  const [tab, setTab] = useState<Tab>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSelectLocal = async () => {
    await setStorageMode('local');
    window.location.reload();
  };

  const handleSelectCloud = async () => {
    await setStorageMode('cloud');
    setStep('cloud-login');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    const fn = tab === 'login' ? signInWithEmail : signUpWithEmail;
    const { error: err } = await fn(email, password);

    setSubmitting(false);
    if (err) {
      setError(err);
    } else {
      navigate('/generate', { replace: true });
    }
  };

  const handleGuest = async () => {
    setError('');
    setSubmitting(true);
    const { error: err } = await signInAnonymously();
    setSubmitting(false);
    if (err) {
      setError(err);
    } else {
      navigate('/generate', { replace: true });
    }
  };

  if (step === 'mode-select') {
    return (
      <div className="flex flex-col h-screen bg-[#f0f4ff]">
        <div className="flex-1 flex flex-col items-center justify-center px-6">
          <h1 className="text-lg font-semibold text-[#0f172a] mb-1">欢迎使用</h1>
          <p className="text-xs text-[#64748b] mb-6">选择存储模式开始使用</p>

          <div className="w-full max-w-xs space-y-3">
            <button
              onClick={handleSelectLocal}
              className="w-full p-4 text-left rounded-xl bg-white shadow-[0_1px_4px_rgba(0,97,255,0.06)] hover:shadow-md transition-all border border-transparent hover:border-[#0061FF]/20"
            >
              <p className="text-sm font-medium text-[#0f172a] mb-1">本地模式</p>
              <p className="text-[11px] text-[#64748b] leading-relaxed">
                数据存储在本地，开箱即用。仅需配置 API Key 即可开始创作。
              </p>
            </button>

            <button
              onClick={handleSelectCloud}
              className="w-full p-4 text-left rounded-xl bg-white shadow-[0_1px_4px_rgba(0,97,255,0.06)] hover:shadow-md transition-all border border-transparent hover:border-[#0061FF]/20"
            >
              <p className="text-sm font-medium text-[#0f172a] mb-1">云存储模式</p>
              <p className="text-[11px] text-[#64748b] leading-relaxed">
                数据存储在 Supabase 云端，支持跨设备同步。需要自行配置 Supabase 项目。
              </p>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen bg-[#f0f4ff]">
      <div className="flex-1 flex flex-col items-center justify-center px-6">
        <h1 className="text-lg font-semibold text-[#0f172a] mb-1">云存储模式</h1>
        <p className="text-xs text-[#64748b] mb-6">登录 Supabase 账户</p>

        <div className="flex w-full max-w-xs mb-4 p-1 rounded-xl bg-white shadow-[0_1px_4px_rgba(0,97,255,0.06)]">
          <button
            className={`flex-1 py-2 text-sm rounded-lg transition-all duration-200 ${tab === 'login' ? 'bg-gradient-to-r from-[#0061FF] to-[#60EFFF] text-white font-medium shadow-sm' : 'text-[#64748b] hover:bg-[#f0f4ff]'}`}
            onClick={() => { setTab('login'); setError(''); }}
          >
            登录
          </button>
          <button
            className={`flex-1 py-2 text-sm rounded-lg transition-all duration-200 ${tab === 'register' ? 'bg-gradient-to-r from-[#0061FF] to-[#60EFFF] text-white font-medium shadow-sm' : 'text-[#64748b] hover:bg-[#f0f4ff]'}`}
            onClick={() => { setTab('register'); setError(''); }}
          >
            注册
          </button>
        </div>

        <form className="w-full max-w-xs space-y-3" onSubmit={handleSubmit}>
          <input type="email" placeholder="邮箱" value={email}
            onChange={(e) => setEmail(e.target.value)} required
            className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0061FF]/30 focus:border-[#0061FF] transition-all" />
          <input type="password" placeholder="密码" value={password}
            onChange={(e) => setPassword(e.target.value)} required minLength={6}
            className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0061FF]/30 focus:border-[#0061FF] transition-all" />

          {error && <p className="text-xs text-red-500">{error}</p>}

          <button type="submit" disabled={submitting}
            className="w-full py-2 text-sm font-medium text-white bg-gradient-to-r from-[#0061FF] to-[#60EFFF] rounded-xl hover:shadow-md hover:scale-[1.02] active:scale-100 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100">
            {submitting ? '...' : tab === 'login' ? '登录' : '注册'}
          </button>
        </form>

        <p className="w-full max-w-xs my-4 text-center text-xs text-[#94a3b8]">或继续以游客身份体验</p>

        <button onClick={handleGuest} disabled={submitting}
          className="w-full max-w-xs py-2 text-sm text-[#64748b] border border-gray-200 rounded-xl hover:bg-[#f0f4ff] hover:border-[#0061FF]/20 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed">
          游客模式
        </button>

        <button onClick={() => setStep('mode-select')}
          className="mt-4 text-[11px] text-[#94a3b8] hover:text-[#0061FF] transition-colors">
          切换到本地模式
        </button>
      </div>
    </div>
  );
}
