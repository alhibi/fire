/**
 * The shape of an article before its words arrive: a world-tinted cover, a
 * title block, and the measure of the prose. Shared by the route boundary and
 * the in-page Suspense fallback so the hand-off is invisible.
 */
export function ReaderSkeleton({ kind }: { kind: 'psy' | 'aeo' | 'noe' }) {
  const name = kind === 'aeo' ? 'Aeon' : kind === 'noe' ? 'Noema' : 'Psyche';

  return (
    <div id="main" className={`rdr-skel rdr-skel--${kind}`} aria-busy="true">
      <span className="visually-hidden">يُجهّز النص الكامل من {name}…</span>
      <div className="rdr-skel__rail" aria-hidden="true" />

      <div className="rdr-skel__bar" aria-hidden="true">
        <span className="skel skel--back" />
        <span className="skel skel--source" />
      </div>

      <div className="rdr-skel__head" aria-hidden="true">
        {kind !== 'psy' ? (
          <div className="rdr-skel__frame">
            <span className="skel skel--plate" />
          </div>
        ) : null}
        <div className="rdr-skel__head-inner">
          <span className="skel skel--kicker" />
          <span className="skel skel--title" />
          <span className="skel skel--title skel--short" />
          <span className="skel skel--dek" />
          <span className="skel skel--meta" />
        </div>
      </div>

      <div className="rdr-skel__body">
        <p className="rdr-skel__note">نجلب النص الكامل من {name} ونُعِدّ النسخة العربية…</p>
        <div className="rdr-skel__lines" aria-hidden="true">
          <span className="skel skel--line" />
          <span className="skel skel--line" />
          <span className="skel skel--line skel--wide" />
          <span className="skel skel--line" />
          <span className="skel skel--line skel--short" />
          <span className="skel skel--line" />
          <span className="skel skel--line skel--wide" />
          <span className="skel skel--line" />
        </div>
      </div>
    </div>
  );
}
