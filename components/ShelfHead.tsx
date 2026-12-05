import Link from 'next/link';

export function ShelfHead() {
  return (
    <header className="shelf-head">
      <Link href="/" className="shelf-brand">
        <span className="warm">FIRE</span>
        <span className="amp">,</span>
        <span className="cold">FROST</span>
        <span className="amp">&amp;</span>
        <span className="earth">EARTH</span>
      </Link>
      <div className="shelf-head__links">
        <Link href="/psyche" className="shelf-world-link shelf-world-link--psy">
          <span className="dot" aria-hidden="true" />
          <span>Psyche</span>
        </Link>
        <Link href="/aeon" className="shelf-world-link shelf-world-link--aeo">
          <span className="dot" aria-hidden="true" />
          <span>Aeon</span>
        </Link>
        <Link href="/noema" className="shelf-world-link shelf-world-link--noe">
          <span className="dot" aria-hidden="true" />
          <span>Noema</span>
        </Link>
        <Link href="/search" className="shelf-world-link">
          بحث
        </Link>
        <Link href="/library" className="shelf-world-link">
          المكتبة
        </Link>
      </div>
    </header>
  );
}
