import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { setStorageMode } from '@/lib/config';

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

  const cardClass = 'w-full p-4 text-left rounded-[var(--radius-md)] transition-all cursor-pointer hover:scale-[1.01] active:scale-[0.99]';
  const inputClass = 'w-full px-3 py-2.5 text-[13px] rounded-[var(--radius-md)] placeholder:text-[var(--text-tertiary)]';

  if (step === 'mode-select') {
    return (
      <div className="flex flex-col h-screen" style={{ backgroundColor: 'var(--surface-base)' }}>
        <div className="flex-1 flex flex-col items-center justify-center px-6">
          <h1
            className="text-xl font-bold mb-1"
            style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-display)' }}
          >
            Prompt Copilot
          </h1>
          <p className="text-[12px] mb-8" style={{ color: 'var(--text-tertiary)' }}>选择存储模式开始创作</p>

          <div className="w-full max-w-xs space-y-3">
            <button
              type="button"
              onClick={handleSelectLocal}
              className={cardClass}
              style={{ backgroundColor: 'var(--surface-raised)', border: '1px solid var(--border)' }}
            >
              <div className="flex items-center gap-2 mb-1">
                <div className="w-6 h-6 rounded-full flex items-center justify-center" style={{ background: 'var(--theme-gradient)' }}>
                  <svg className="w-3.5 h-3.5" style={{ color: '#fff' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375" />
                  </svg>
                </div>
                <p className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-display)' }}>本地模式</p>
              </div>
              <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                数据存储在本地，开箱即用。仅需配置 API Key 即可开始创作。
              </p>
            </button>

            <button
              type="button"
              onClick={handleSelectCloud}
              className={cardClass}
              style={{ backgroundColor: 'var(--surface-raised)', border: '1px solid var(--border)' }}
            >
              <div className="flex items-center gap-2 mb-1">
                <div className="w-6 h-6 rounded-full flex items-center justify-center" style={{ background: 'var(--theme-gradient)' }}>
                  <svg className="w-3.5 h-3.5" style={{ color: '#fff' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15a4.5 4.5 0 004.5 4.5H18a3.75 3.75 0 001.332-7.257 3 3 0 00-3.758-3.848 5.25 5.25 0 00-10.233 2.33A4.502 4.502 0 002.25 15z" />
                  </svg>
                </div>
                <p className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-display)' }}>云存储模式</p>
              </div>
              <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                数据存储在 Supabase 云端，支持跨设备同步。需要自行配置 Supabase 项目。
              </p>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen" style={{ backgroundColor: 'var(--surface-base)' }}>
      <div className="flex-1 flex flex-col items-center justify-center px-6">
        <h1
          className="text-xl font-bold mb-1"
          style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-display)' }}
        >
          云存储模式
        </h1>
        <p className="text-[12px] mb-6" style={{ color: 'var(--text-tertiary)' }}>登录 Supabase 账户</p>

        <div
          className="flex w-full max-w-xs mb-4 p-1 rounded-[var(--radius-md)]"
          style={{ backgroundColor: 'var(--surface-raised)', border: '1px solid var(--border)' }}
        >
          <button
            type="button"
            className="flex-1 py-2 text-[13px] font-medium rounded-[var(--radius-sm)]"
            style={{
              background: tab === 'login' ? 'var(--theme-gradient)' : 'transparent',
              color: tab === 'login' ? '#fff' : 'var(--text-secondary)',
              fontFamily: 'var(--font-display)',
            }}
            onClick={() => {
              setTab('login');
              setError('');
            }}
          >
            登录
          </button>
          <button
            type="button"
            className="flex-1 py-2 text-[13px] font-medium rounded-[var(--radius-sm)]"
            style={{
              background: tab === 'register' ? 'var(--theme-gradient)' : 'transparent',
              color: tab === 'register' ? '#fff' : 'var(--text-secondary)',
              fontFamily: 'var(--font-display)',
            }}
            onClick={() => {
              setTab('register');
              setError('');
            }}
          >
            注册
          </button>
        </div>

        <form className="w-full max-w-xs space-y-3" onSubmit={handleSubmit}>
          <input
            type="email"
            placeholder="邮箱"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className={inputClass}
            style={{ backgroundColor: 'var(--surface-overlay)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}
          />
          <input
            type="password"
            placeholder="密码"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
            className={inputClass}
            style={{ backgroundColor: 'var(--surface-overlay)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}
          />

          {error && <p className="text-[12px]" style={{ color: 'var(--rose)' }}>{error}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="btn-gradient w-full py-2.5 text-[13px] rounded-[var(--radius-md)] disabled:opacity-50 disabled:cursor-not-allowed"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {submitting ? '...' : tab === 'login' ? '登录' : '注册'}
          </button>
        </form>

        <p className="w-full max-w-xs my-5 text-center text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
          或继续以游客身份体验
        </p>

        <button
          type="button"
          onClick={handleGuest}
          disabled={submitting}
          className="w-full max-w-xs py-2.5 text-[13px] font-medium rounded-[var(--radius-md)] hover:opacity-80 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          style={{ color: 'var(--text-secondary)', border: '1px solid var(--border)' }}
        >
          游客模式
        </button>

        <button
          type="button"
          onClick={() => setStep('mode-select')}
          className="mt-5 text-[11px] hover:opacity-70 transition-opacity"
          style={{ color: 'var(--text-tertiary)' }}
        >
          切换到本地模式
        </button>
      </div>
    </div>
  );
}
