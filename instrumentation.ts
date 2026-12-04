/**
 * The archive starts warming itself when the server comes up: the whole feed
 * (old essays included) is translated once, then re-checked every half hour so
 * a newly published essay is already in Arabic before a reader opens it.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  if (process.env.NEXT_PHASE === 'phase-production-build') return;
  if (process.env.FF_PRETRANSLATE === '0') return;

  // Workers have no long-lived process and no writable archive; the prepared
  // translations ship inside the bundle and new ones are fetched on demand.
  const onWorkers =
    typeof navigator !== 'undefined' && /Cloudflare-Workers/i.test(navigator.userAgent);
  if (onWorkers) return;

  try {
    const { startWarm } = await import('./lib/prewarm');

    const kick = () => {
      try {
        startWarm();
      } catch {
        /* on-demand translation still covers the reader */
      }
    };

    // Only the Node runtime can hold the archive; the edge bundle never sees it.
    const initial = setTimeout(kick, 6000);
    const timer = setInterval(kick, 30 * 60 * 1000);
    (initial as unknown as { unref?: () => void }).unref?.();
    (timer as unknown as { unref?: () => void }).unref?.();
    console.log('[fire-and-frost] pre-translation warmer scheduled');
  } catch (error) {
    console.error('[fire-and-frost] warmer unavailable', error);
  }
}
