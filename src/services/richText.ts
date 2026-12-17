const ALLOWED_TAGS = new Set([
  'p',
  'br',
  'div',
  'span',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'strike',
  'del',
  'h1',
  'h2',
  'h3',
  'h4',
  'blockquote',
  'ul',
  'ol',
  'li',
  'a',
  'font',
  'sub',
  'sup',
  'hr',
]);

const DROP_WITH_CONTENT_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'meta',
  'link',
  'base',
  'noscript',
]);

const ALLOWED_FONT_SIZES = new Set(['1', '2', '3', '4', '5', '6', '7']);

export const FONT_SIZE_PX_MAP: Record<string, string> = {
  '1': '0.75rem',
  '2': '0.875rem',
  '3': '1rem',
  '4': '1.125rem',
  '5': '1.375rem',
  '6': '1.75rem',
  '7': '2.125rem',
};

export function isProbablyHtml(value: string): boolean {
  return /<\/?(p|div|br|span|strong|b|em|i|u|s|strike|del|h[1-6]|blockquote|ul|ol|li|a|font|sub|sup|hr)(\s[^>]*)?>/i.test(
    value
  );
}

export function isSafeCssColor(val: string): boolean {
  const v = val.trim();
  if (!v || /url\s*\(|expression\s*\(|javascript:/i.test(v)) return false;
  if (v === 'transparent' || v === 'inherit' || v === 'currentColor') {
    return true;
  }
  if (/^#[0-9a-f]{3,8}$/i.test(v)) return true;
  if (
    /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i.test(
      v
    )
  ) {
    return true;
  }
  if (/^[a-z]{3,20}$/i.test(v)) return true;
  return false;
}

export function isSafeUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  return /^(https?:\/\/|mailto:)/i.test(trimmed);
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function plainTextToSanitizedHtml(text: string): string {
  const normalized = text.replace(/\r\n/g, '\n');
  if (!normalized.trim()) return '';

  const paragraphs = normalized.split(/\n{2,}/);
  return paragraphs
    .map((para) => {
      const lines = para.split('\n').map((line) => escapeHtmlText(line));
      return `<p>${lines.join('<br>')}</p>`;
    })
    .join('');
}

export function parseSafeStyleMap(styleAttr: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!styleAttr) return out;

  const declarations = styleAttr.split(';');
  for (const decl of declarations) {
    const idx = decl.indexOf(':');
    if (idx === -1) continue;
    const prop = decl.slice(0, idx).trim().toLowerCase();
    const val = decl.slice(idx + 1).trim();
    if (!val || /url\s*\(|expression\s*\(|javascript:/i.test(val)) continue;

    switch (prop) {
      case 'color':
      case 'background-color':
        if (isSafeCssColor(val)) {
          out[prop] = val;
        }
        break;
      case 'text-align':
        if (/^(left|center|right|justify|start|end)$/i.test(val)) {
          out[prop] = val.toLowerCase();
        }
        break;
      case 'font-weight':
        if (/^(normal|bold|bolder|lighter|[1-9]00)$/i.test(val)) {
          out[prop] = val;
        }
        break;
      case 'font-style':
        if (/^(normal|italic|oblique)$/i.test(val)) {
          out[prop] = val.toLowerCase();
        }
        break;
      case 'text-decoration':
      case 'text-decoration-line':
        if (/^(none|underline|line-through|underline line-through)$/i.test(val)) {
          out['text-decoration'] = val.toLowerCase();
        }
        break;
      case 'font-size':
        if (/^\d+(?:\.\d+)?(px|rem|em|%)$/i.test(val)) {
          out[prop] = val;
        }
        break;
      case 'margin-left':
      case 'padding-left':
        if (/^\d+(?:\.\d+)?(px|rem|em)$/i.test(val)) {
          out[prop] = val;
        }
        break;
      default:
        break;
    }
  }
  return out;
}

function serializeStyleMap(styles: Record<string, string>): string {
  return Object.entries(styles)
    .map(([k, v]) => `${k}: ${v}`)
    .join('; ');
}

function sanitizeDomNode(node: Node, targetDoc: Document): Node | null {
  if (node.nodeType === Node.TEXT_NODE) {
    return targetDoc.createTextNode(node.textContent ?? '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }

  const el = node as Element;
  const tag = el.tagName.toLowerCase();

  if (DROP_WITH_CONTENT_TAGS.has(tag)) {
    return null;
  }

  if (!ALLOWED_TAGS.has(tag)) {
    const frag = targetDoc.createDocumentFragment();
    el.childNodes.forEach((child) => {
      const sanitizedChild = sanitizeDomNode(child, targetDoc);
      if (sanitizedChild) frag.appendChild(sanitizedChild);
    });
    return frag;
  }

  const cleanEl = targetDoc.createElement(tag);

  if (tag === 'a') {
    const href = el.getAttribute('href') || '';
    if (isSafeUrl(href)) {
      cleanEl.setAttribute('href', href.trim());
      cleanEl.setAttribute('target', '_blank');
      cleanEl.setAttribute('rel', 'noopener noreferrer');
    }
  }

  if (tag === 'font') {
    const size = el.getAttribute('size') || '';
    if (ALLOWED_FONT_SIZES.has(size.trim())) {
      cleanEl.setAttribute('size', size.trim());
    }
    const color = el.getAttribute('color') || '';
    if (color && isSafeCssColor(color)) {
      cleanEl.setAttribute('color', color.trim());
    }
  }

  const alignAttr = el.getAttribute('align');
  const styleMap = parseSafeStyleMap(el.getAttribute('style') || '');
  if (
    alignAttr &&
    !styleMap['text-align'] &&
    /^(left|center|right|justify)$/i.test(alignAttr.trim())
  ) {
    styleMap['text-align'] = alignAttr.trim().toLowerCase();
  }

  const serializedStyle = serializeStyleMap(styleMap);
  if (serializedStyle) {
    cleanEl.setAttribute('style', serializedStyle);
  }

  el.childNodes.forEach((child) => {
    const sanitizedChild = sanitizeDomNode(child, targetDoc);
    if (sanitizedChild) cleanEl.appendChild(sanitizedChild);
  });

  return cleanEl;
}

export function sanitizeRichHtml(rawContent: string): string {
  if (!rawContent || !rawContent.trim()) return '';
  if (!isProbablyHtml(rawContent)) {
    return plainTextToSanitizedHtml(rawContent);
  }
  if (typeof DOMParser === 'undefined') {
    return plainTextToSanitizedHtml(rawContent.replace(/<[^>]+>/g, ''));
  }

  const parser = new DOMParser();
  const parsed = parser.parseFromString(rawContent, 'text/html');
  const cleanDoc = document.implementation.createHTMLDocument('');

  parsed.body.childNodes.forEach((child) => {
    const sanitized = sanitizeDomNode(child, cleanDoc);
    if (sanitized) cleanDoc.body.appendChild(sanitized);
  });

  return cleanDoc.body.innerHTML;
}

export function populateEditableFromSanitizedContent(
  container: HTMLElement,
  rawContent: string
): void {
  const safeHtml = sanitizeRichHtml(rawContent);
  container.replaceChildren();
  if (!safeHtml || typeof DOMParser === 'undefined') return;

  const parser = new DOMParser();
  const parsed = parser.parseFromString(safeHtml, 'text/html');
  parsed.body.childNodes.forEach((child) => {
    container.appendChild(document.importNode(child, true));
  });
}

export function richHtmlToPlainText(value: string): string {
  if (!value) return '';
  if (!isProbablyHtml(value)) return value.trim();
  if (typeof DOMParser === 'undefined') {
    return value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  const parser = new DOMParser();
  const parsed = parser.parseFromString(value, 'text/html');
  const blockTags = new Set([
    'p',
    'div',
    'h1',
    'h2',
    'h3',
    'h4',
    'blockquote',
    'li',
    'br',
    'hr',
  ]);
  const parts: string[] = [];

  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      parts.push(node.textContent ?? '');
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const tag = (node as Element).tagName.toLowerCase();
    if (DROP_WITH_CONTENT_TAGS.has(tag)) return;
    node.childNodes.forEach(walk);
    if (blockTags.has(tag)) {
      parts.push(' ');
    }
  };

  parsed.body.childNodes.forEach(walk);
  return parts.join('').replace(/\s+/g, ' ').trim();
}
