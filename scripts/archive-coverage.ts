import { getFeed } from '../lib/feeds';
import { SOURCE_IDS } from '../lib/sources';
import { storedTranslation } from '../lib/translate';

/**
 * Archive coverage report: every non-video essay in the three live feeds, and
 * whether the Arabic edition is already on disk.
 *
 *   npm run coverage
 */

async function main() {
  for (const source of SOURCE_IDS) {
    let feed;
    try {
      feed = await getFeed(source, { force: true });
    } catch (error) {
      console.log(`${source}: feed unavailable (${String((error as Error)?.message ?? error)})`);
      continue;
    }

    const essays = feed.items.filter((item) => item.kind !== 'video');
    const missing: string[] = [];
    let ready = 0;

    for (const item of essays) {
      const stored = await storedTranslation(item.url);
      if (stored) ready += 1;
      else missing.push(item.url);
    }

    console.log(
      `${source}: ${ready}/${essays.length} ready${feed.stale ? ' (stale feed)' : ''} · fetched ${new Date(feed.fetchedAt).toISOString()}`,
    );
    for (const url of missing.slice(0, 12)) console.log(`  missing ${url}`);
    if (missing.length > 12) console.log(`  … ${missing.length - 12} more missing`);
  }
}

void main();
