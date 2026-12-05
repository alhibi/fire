import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { WorldTransitionProvider } from '@/components/WorldTransition';
import '@/styles/base.css';
import '@/styles/gate.css';
import '@/styles/worlds.css';
import '@/styles/noema.css';
import '@/styles/reader.css';
import '@/styles/shelf.css';
import '@/styles/archive.css';

export const metadata: Metadata = {
  title: {
    default: 'FIRE, FROST & EARTH — قارئ Psyche وAeon وNoema',
    template: '%s · FIRE, FROST & EARTH',
  },
  description:
    'قارئ عربي تحريري لثلاثة عوالم: Psyche عالم اللهب، Aeon عالم الصقيع، وNoema عالم التراب. قراءة كاملة، حفظ، وسجل قراءة على جهازك.',
  applicationName: 'FIRE, FROST & EARTH',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#0a0b0c',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://images.aeonmedia.co" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://images.aeonmedia.co" />
        <link rel="preconnect" href="https://noemamag.imgix.net" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://noemamag.imgix.net" />
        <link rel="dns-prefetch" href="https://www.noemamag.com" />
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/npm/@dawod/thmanyah-font-web@1.2.0/index.min.css"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300..700;1,9..144,400&family=Newsreader:ital,opsz,wght@0,6..72,300..600;1,6..72,300..500&family=IBM+Plex+Sans+Arabic:wght@300;400;500;600;700&display=swap"
        />
      </head>
      <body>
        <a className="skip-link" href="#main">
          تجاوز إلى المحتوى
        </a>
        <WorldTransitionProvider>{children}</WorldTransitionProvider>
      </body>
    </html>
  );
}
