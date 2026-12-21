import type { Metadata, Viewport } from 'next';
import './globals.css';
import './design.css';
import './premium.css';
import './workspace.css';
import './product.css';
import './future.css';
import './flow.css';
import './experience.css';
import { BrandProvider } from '@/contexts/BrandContext';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { AuthProvider } from '@/contexts/AuthContext';
import { FeatureBoundary } from '@/components/FeatureBoundary';
import { PWAInstallPrompt } from '@/components/PWAInstallPrompt';
import { OfflineIndicator } from '@/components/OfflineIndicator';
import { UpdatePrompt } from '@/components/UpdatePrompt';

export const metadata: Metadata = {
  title: { default: 'Krypton | A better school day', template: '%s | Krypton' },
  description: 'Bring your school day together. A welcoming place for school teams, students and families.',
  manifest: '/manifest.json',
  icons: {
    icon: '/krypton-icon.png',
    apple: '/krypton-icon.png',
    shortcut: '/krypton-icon.png',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'School App',
  },
};

export const viewport: Viewport = {
  themeColor: '#0f766e',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <BrandProvider><LanguageProvider>
          <AuthProvider>
            <FeatureBoundary>
              {children}
              <PWAInstallPrompt />
              <OfflineIndicator />
              <UpdatePrompt />
            </FeatureBoundary>
          </AuthProvider>
        </LanguageProvider></BrandProvider>
      </body>
    </html>
  );
}
