import type { MetadataRoute } from 'next';

/**
 * A private reader: there is nothing here for a search engine to index, and
 * every page also sends `noindex`. This file keeps well-behaved crawlers from
 * spending the site's upstream budget on feeds and article extraction.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', disallow: '/' }],
  };
}
