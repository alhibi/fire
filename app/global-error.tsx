'use client';

/**
 * Last resort: the root layout itself failed, so nothing from the app shell can
 * be trusted. Styles are inline on purpose.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="ar" dir="rtl">
      <body
        style={{
          margin: 0,
          minHeight: '100dvh',
          display: 'grid',
          placeItems: 'center',
          background: '#0a0b0c',
          color: '#efe7df',
          fontFamily:
            '"IBM Plex Sans Arabic", "Segoe UI", system-ui, -apple-system, sans-serif',
          padding: '32px',
        }}
      >
        <main style={{ maxWidth: 520, textAlign: 'right' }}>
          <p
            style={{
              fontFamily: 'Georgia, serif',
              letterSpacing: '0.3em',
              fontSize: 11,
              color: '#f39563',
              margin: '0 0 18px',
            }}
          >
            FIRE, FROST &amp; EARTH
          </p>
          <h1 style={{ fontSize: 30, lineHeight: 1.2, margin: '0 0 12px' }}>تعذّر فتح القارئ</h1>
          <p style={{ fontSize: 14, lineHeight: 1.9, color: 'rgba(233,229,223,.6)', margin: '0 0 24px' }}>
            حدث خطأ في الهيكل الأساسي للتطبيق. مكتبتك ومواضع قراءتك محفوظة على جهازك، ويمكنك
            المحاولة من جديد.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              font: 'inherit',
              fontSize: 13,
              padding: '11px 20px',
              borderRadius: 999,
              border: '1px solid rgba(240,150,100,.5)',
              background: 'rgba(226,87,43,.16)',
              color: '#ffe4d2',
              cursor: 'pointer',
            }}
          >
            حاول مرة أخرى
          </button>
          {error.digest ? (
            <p style={{ fontSize: 11, color: 'rgba(233,229,223,.35)', marginTop: 20 }}>
              المرجع: {error.digest}
            </p>
          ) : null}
        </main>
      </body>
    </html>
  );
}
