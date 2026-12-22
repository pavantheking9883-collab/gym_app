import type { Metadata, Viewport } from 'next';
import { Inter, Noto_Sans_Telugu } from 'next/font/google';
import { AuthSessionProvider } from '../components/AuthSessionProvider';
import { ServiceWorkerRegistrar } from '../components/ServiceWorkerRegistrar';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const notoTelugu = Noto_Sans_Telugu({ subsets: ['telugu'], variable: '--font-telugu' });

export const metadata: Metadata = {
  title: 'TFC I GYM',
  description: 'Twenty First Century Indian Gym — Mobile-first Fitness & Member Companion',
  icons: {
    icon: '/icon-192.png',
    apple: '/icon-192.png',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0b0d12',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${inter.variable} ${notoTelugu.variable}`}>
      <body className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] antialiased font-sans">
        <ServiceWorkerRegistrar />
        <AuthSessionProvider>{children}</AuthSessionProvider>
      </body>
    </html>
  );
}
