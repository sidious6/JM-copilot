import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from '@/contexts/AuthContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { GenerationProvider } from '@/contexts/GenerationContext';
import { Layout } from '@/components/Layout';
import { LoginPage } from '@/pages/auth/LoginPage';
import { GeneratePage } from '@/pages/generate/GeneratePage';
import { HistoryPage } from '@/pages/history/HistoryPage';
import { ConversationPage } from '@/pages/conversation/ConversationPage';
import { FavoritesPage } from '@/pages/favorites/FavoritesPage';
import { PresetsPage } from '@/pages/presets/PresetsPage';
import { SettingsPage } from '@/pages/settings/SettingsPage';

export function App() {
  return (
    <AuthProvider>
      <ToastProvider>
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
              </Route>
            </Routes>
          </HashRouter>
        </GenerationProvider>
      </ToastProvider>
    </AuthProvider>
  );
}
