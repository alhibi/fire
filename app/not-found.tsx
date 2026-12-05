import Link from 'next/link';
import { ShelfHead } from '@/components/ShelfHead';

export default function NotFound() {
  return (
    <div className="shelf">
      <div className="shelf__aura" aria-hidden="true" />
      <div className="shelf__page">
        <ShelfHead />
        <main className="shelf-main" id="main">
          <div className="shelf-empty">
            <span className="shelf-empty__mark" aria-hidden="true">
              <span style={{ width: 10, height: 10, background: '#7f8c94' }} />
            </span>
            <h1 className="shelf-empty__title">لا توجد صفحة هنا</h1>
            <p className="shelf-empty__text">
              الرابط الذي فتحته لا يشير إلى مقال في Psyche أو Aeon أو Noema. عُد إلى البوابة واختر عالماً.
            </p>
            <div className="shelf-empty__links">
              <Link className="shelf-world-link" href="/">
                البوابة
              </Link>
              <Link className="shelf-world-link shelf-world-link--psy" href="/psyche">
                <span className="dot" aria-hidden="true" />
                <span>عالم اللهب</span>
              </Link>
              <Link className="shelf-world-link shelf-world-link--aeo" href="/aeon">
                <span className="dot" aria-hidden="true" />
                <span>عالم الصقيع</span>
              </Link>
              <Link className="shelf-world-link shelf-world-link--noe" href="/noema">
                <span className="dot" aria-hidden="true" />
                <span>عالم التراب</span>
              </Link>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
