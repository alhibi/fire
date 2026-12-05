'use client';

import Link from 'next/link';
import { useEffect } from 'react';

export default function ErrorRoom({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[fire-and-frost]', error);
  }, [error]);

  return (
    <div className="shelf error-room">
      <div className="shelf__aura" aria-hidden="true" />
      <div className="shelf__page">
        <main className="shelf-main error-room__main">
          <span className="shelf-kicker">FIRE, FROST &amp; EARTH</span>
          <h1 className="shelf-title">انقطع الخيط</h1>
          <p className="shelf-sub">
            حدث خطأ غير متوقع أثناء تجهيز هذه الصفحة. لا شيء مما حفظته ضاع: المكتبة وسجل القراءة
            محفوظان على جهازك.
          </p>
          <div className="error-room__actions">
            <button type="button" className="error-room__primary" onClick={reset}>
              حاول مرة أخرى
            </button>
            <Link className="error-room__link" href="/psyche">
              عالم اللهب
            </Link>
            <Link className="error-room__link" href="/aeon">
              عالم الصقيع
            </Link>
            <Link className="error-room__link" href="/noema">
              عالم التراب
            </Link>
            <Link className="error-room__link" href="/library">
              المكتبة
            </Link>
          </div>
          {error.digest ? <p className="error-room__digest">المرجع: {error.digest}</p> : null}
        </main>
      </div>
    </div>
  );
}
