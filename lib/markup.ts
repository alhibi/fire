import { parseHTML } from 'linkedom';

/**
 * Pure markup surgery for the translation engine.
 *
 * Everything here is deterministic and network-free, which keeps the risky
 * parts of translation — chunking, unwrapping and sanitizing provider output —
 * testable without calling Bing.
 */

/** The endpoint rejects a request at 1000 characters, wrapper included. */
export const MAX_CHUNK = 860;
const SOFT_CHUNK = 940;

const VOID_TAGS = /^(br|hr|img|source|input|meta|link|area|base|col|embed|param|track|wbr)$/i;

/**
 * The DOM serializer leaves `&` bare inside attribute values, which is fine
 * for a browser but invalid HTML. Escape only ampersands that do not already
 * begin an entity, so query strings stay readable and re-running is a no-op.
 */
export function escapeBareAmpersands(html: string): string {
  return html.replace(/&(?!(?:[a-zA-Z][a-zA-Z0-9]{1,31}|#\d{1,7}|#x[0-9a-fA-F]{1,6});)/g, '&amp;');
}

export function parseFragment(html: string): any {
  const { document } = parseHTML(
    `<!doctype html><html><body><div id="ff-root">${html}</div></body></html>`,
  ) as unknown as { document: any };
  return document.getElementById('ff-root');
}

/**
 * Split markup on sentence ends that sit outside tags — and only where every
 * inline tag opened so far has also closed. Cutting inside an <a> would strand
 * its opening tag in one request and its words in the next, which is how a
 * source link quietly disappears from the Arabic text.
 */
export function splitHtml(html: string, limit: number = MAX_CHUNK): string[] {
  if (html.length <= limit) return [html];

  const soft = Math.min(SOFT_CHUNK, limit + 80);
  const parts: string[] = [];
  let rest = html;

  while (rest.length > limit) {
    const window = rest.slice(0, Math.min(rest.length, soft));
    let depth = 0;
    let inTag = false;
    let tagStart = 0;
    let sentenceCut = -1;
    let spaceCut = -1;

    for (let index = 0; index < window.length; index += 1) {
      const char = window[index];

      if (char === '<' && /[a-zA-Z/!]/.test(window[index + 1] ?? '')) {
        inTag = true;
        tagStart = index;
        continue;
      }

      if (inTag) {
        if (char === '>') {
          inTag = false;
          const tag = window.slice(tagStart, index + 1);
          const comment = /^<!--/.test(tag);
          const closing = /^<\s*\//.test(tag);
          const name = tag.replace(/^<\s*\/?\s*/, '').split(/[\s/>]/)[0] ?? '';
          const selfClosing = /\/>$/.test(tag) || VOID_TAGS.test(name);
          if (closing) depth = Math.max(0, depth - 1);
          else if (!selfClosing && !comment) depth += 1;
        }
        continue;
      }

      if (depth !== 0) continue;
      if (char === ' ' && index <= limit) spaceCut = index;
      if ((char === '.' || char === '!' || char === '?') && /\s/.test(window[index + 1] ?? ' ')) {
        if (index + 1 <= limit) sentenceCut = index + 1;
        else if (index + 1 <= soft && sentenceCut < 0) sentenceCut = index + 1;
      }
    }

    const cut =
      sentenceCut > 0 ? sentenceCut : spaceCut > 0 ? spaceCut : Math.min(limit, rest.length);
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }

  if (rest.trim()) parts.push(rest);
  return parts;
}

/** The provider mirrors the wrapper tag; we only want what is inside it. */
export function unwrapTranslated(html: string): string {
  const root = parseFragment(html);
  if (!root) return html.trim();

  const children = Array.from(root.children ?? []) as any[];
  if (!children.length) return String(root.innerHTML ?? '').trim();

  if (children.length === 1 && /^(p|div)$/i.test(children[0].tagName ?? '')) {
    return String(children[0].innerHTML ?? '').trim();
  }

  if (
    children.length > 1 &&
    children.every((child: any) => /^(p|div)$/i.test(child.tagName ?? ''))
  ) {
    return children
      .map((child: any) => String(child.innerHTML ?? '').trim())
      .filter(Boolean)
      .join(' ');
  }

  return String(root.innerHTML ?? '').trim();
}

export function tidy(html: string): string {
  return html
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([،؛؟!.,:])/g, '$1')
    .replace(/>\s+</g, '><')
    .trim();
}

export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Rare but real: for a very short string the provider sometimes swallows the
 * `>` of the wrapper and turns the translation into one giant tag name
 * (`<pكيف تم ...>`). Detect it before it ever reaches the page.
 */
export function looksBroken(html: string): boolean {
  return /<[a-zA-Z][^>]*[\u0600-\u06FF]/.test(html);
}

export function inlineCounts(html: string): { anchors: number; inline: number } {
  const root = parseFragment(html);
  if (!root) return { anchors: 0, inline: 0 };
  return {
    anchors: root.querySelectorAll('a').length,
    inline: root.querySelectorAll('a,em,strong,b,i,sup,sub,cite').length,
  };
}

const TRANSLATED_TAGS = new Set([
  'p',
  'h2',
  'h3',
  'h4',
  'ul',
  'ol',
  'li',
  'em',
  'i',
  'strong',
  'b',
  'br',
  'hr',
  'sup',
  'sub',
  'figure',
  'figcaption',
  'blockquote',
  'cite',
  'a',
  'img',
]);

const LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);
const IMAGE_PROTOCOLS = new Set(['http:', 'https:']);

/** A translation may not introduce a protocol the reader's browser can run. */
function safeUrl(value: string, protocols: Set<string>): string | null {
  try {
    const url = new URL(value);
    return protocols.has(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

function unwrapElement(element: any): void {
  const parent = element?.parentNode;
  if (!parent) return;
  while (element.firstChild) parent.insertBefore(element.firstChild, element);
  parent.removeChild(element);
}

/**
 * The translator returns markup; it does not get to return anything else.
 * Tags that are not part of an essay are unwrapped (their words survive), the
 * allow-list is enforced, and link/image URLs must be plain web protocols.
 */
export function sanitize(html: string): string {
  const root = parseFragment(html);
  if (!root) return '';

  root
    .querySelectorAll(
      'script,style,iframe,object,embed,form,input,textarea,select,button,svg,audio,video,source,track,template,canvas',
    )
    .forEach((node: any) => node.remove());

  for (const element of Array.from(root.querySelectorAll('*')) as any[]) {
    const tag = String(element.tagName ?? '').toLowerCase();
    if (!TRANSLATED_TAGS.has(tag)) {
      unwrapElement(element);
      continue;
    }

    if (tag === 'a') {
      const href = element.getAttribute('href');
      const resolved = href ? safeUrl(href, LINK_PROTOCOLS) : null;
      if (!resolved) {
        unwrapElement(element);
        continue;
      }
      element.setAttribute('href', resolved);
      if (element.getAttribute('target') === '_blank') {
        element.setAttribute('rel', 'noopener noreferrer');
      }
    }

    if (tag === 'img') {
      const src = element.getAttribute('src');
      const resolved = src ? safeUrl(src, IMAGE_PROTOCOLS) : null;
      if (!resolved) {
        element.remove();
        continue;
      }
      element.setAttribute('src', resolved);
    }

    for (const attribute of Array.from(element.attributes ?? []) as any[]) {
      const name = String(attribute.name ?? '').toLowerCase();
      const allowed =
        (tag === 'a' && ['href', 'target', 'rel'].includes(name)) ||
        (tag === 'img' && ['src', 'alt', 'loading', 'decoding', 'referrerpolicy'].includes(name));
      if (!allowed) element.removeAttribute(attribute.name);
    }
  }

  root.querySelectorAll('p,div,figure,figcaption,li,blockquote').forEach((element: any) => {
    if (!String(element.textContent ?? '').trim() && !element.querySelector('img')) element.remove();
  });

  // Translation can leave an empty <em></em> where a phrase moved; it would
  // add a gap in the Arabic line for nothing.
  root.querySelectorAll('em,strong,i,b,sup,sub,span').forEach((element: any) => {
    if (!String(element.textContent ?? '').trim() && !element.querySelector('img')) element.remove();
  });

  return escapeBareAmpersands(String(root.innerHTML ?? ''));
}
