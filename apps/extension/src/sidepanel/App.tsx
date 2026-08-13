import { useState, useEffect } from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { AuthProvider } from '@/contexts/AuthContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { GenerationProvider } from '@/contexts/GenerationContext';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { Layout } from '@/components/Layout';
import { LoginPage } from '@/pages/auth/LoginPage';
import { GeneratePage } from '@/pages/generate/GeneratePage';
import { HistoryPage } from '@/pages/history/HistoryPage';
import { ConversationPage } from '@/pages/conversation/ConversationPage';
import { FavoritesPage } from '@/pages/favorites/FavoritesPage';
import { PresetsPage } from '@/pages/presets/PresetsPage';
import { SettingsPage } from '@/pages/settings/SettingsPage';
import { CanvasPage } from '@/pages/canvas/CanvasPage';
import { hydrateCopilotBackendFromStorage } from '@/lib/config';
import { discoverAndSyncCopilotBackend } from '@/lib/api';

export function App() {
  const [copilotBackendReady, setCopilotBackendReady] = useState(false);
  useEffect(() => {
    void (async () => {
      await hydrateCopilotBackendFromStorage();
      await discoverAndSyncCopilotBackend();
      setCopilotBackendReady(true);
    })();
  }, []);

  return (
    <ThemeProvider>
      {!copilotBackendReady ? (
        <div className="flex h-full min-h-[120px] items-center justify-center px-4 text-[13px]" style={{ color: 'var(--text-tertiary)' }}>
          加载中...
        </div>
      ) : (
        <AuthProvider>
          <ToastProvider>
            <LanguageProvider>
            <GenerationProvider>
              <HashRouter>
                <Routes>
                  <Route path="/login" element={<LoginPage />} />
                  <Route element={<Layout />}>
                    <Route index element={<Navigate to="/generate" replace />} />
                    <Route path="/generate" element={<GeneratePage />} />
                    <Route path="/history" element={<HistoryPage />} />
                    <Route path="/conversation/:id" element={<ConversationPage />} />
                    <Route path="/favorites" element={<FavoritesPage />} />
                    <Route path="/presets" element={<PresetsPage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                    <Route path="/canvas" element={<CanvasPage />} />
                  </Route>
                </Routes>
              </HashRouter>
            </GenerationProvider>
            </LanguageProvider>
          </ToastProvider>
        </AuthProvider>
      )}
    </ThemeProvider>
  );
}
