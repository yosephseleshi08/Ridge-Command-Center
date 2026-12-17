import React, { useMemo } from 'react';
import {
  FONT_SIZE_PX_MAP,
  isSafeCssColor,
  isSafeUrl,
  parseSafeStyleMap,
  sanitizeRichHtml,
} from '../services/richText';

interface RichTextDocumentProps {
  content: string;
}

const VOID_TAGS = new Set(['br', 'hr']);

function cssMapToReactStyle(
  styleMap: Record<string, string>
): React.CSSProperties {
  const style: React.CSSProperties = {};
  if (styleMap['color']) style.color = styleMap['color'];
  if (styleMap['background-color']) {
    style.backgroundColor = styleMap['background-color'];
  }
  if (styleMap['text-align']) {
    style.textAlign = styleMap['text-align'] as React.CSSProperties['textAlign'];
  }
  if (styleMap['font-weight']) {
    style.fontWeight = styleMap['font-weight'] as React.CSSProperties['fontWeight'];
  }
  if (styleMap['font-style']) {
    style.fontStyle = styleMap['font-style'] as React.CSSProperties['fontStyle'];
  }
  if (styleMap['text-decoration']) {
    style.textDecoration = styleMap['text-decoration'];
  }
  if (styleMap['font-size']) {
    style.fontSize = styleMap['font-size'];
  }
  if (styleMap['margin-left']) {
    style.marginLeft = styleMap['margin-left'];
  }
  if (styleMap['padding-left']) {
    style.paddingLeft = styleMap['padding-left'];
  }
  return style;
}

function domNodeToReact(node: Node, key: string): React.ReactNode {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }

  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  const styleMap = parseSafeStyleMap(el.getAttribute('style') || '');
  const style = cssMapToReactStyle(styleMap);

  const children = VOID_TAGS.has(tag)
    ? undefined
    : Array.from(el.childNodes).map((child, idx) =>
        domNodeToReact(child, `${key}-${idx}`)
      );

  if (tag === 'a') {
    const href = el.getAttribute('href') || '';
    if (!isSafeUrl(href)) {
      return React.createElement('span', { key, style }, children);
    }
    return React.createElement(
      'a',
      {
        key,
        href,
        target: '_blank',
        rel: 'noopener noreferrer',
        style,
        className:
          'text-indigo-600 dark:text-indigo-400 underline underline-offset-2 hover:text-indigo-500',
      },
      children
    );
  }

  if (tag === 'font') {
    const sizeAttr = el.getAttribute('size') || '';
    const colorAttr = el.getAttribute('color') || '';
    const fontStyle: React.CSSProperties = { ...style };
    if (sizeAttr && FONT_SIZE_PX_MAP[sizeAttr]) {
      fontStyle.fontSize = FONT_SIZE_PX_MAP[sizeAttr];
      fontStyle.lineHeight = '1.45';
    }
    if (colorAttr && isSafeCssColor(colorAttr) && !fontStyle.color) {
      fontStyle.color = colorAttr;
    }
    return React.createElement('span', { key, style: fontStyle }, children);
  }

  const props: Record<string, unknown> = { key };
  if (Object.keys(style).length > 0) {
    props.style = style;
  }

  if (VOID_TAGS.has(tag)) {
    return React.createElement(tag, props);
  }

  return React.createElement(tag, props, children);
}

export const DOCUMENT_PROSE_CLASSES =
  'text-[15px] sm:text-base leading-[1.78] text-slate-800 dark:text-slate-100 break-words ' +
  '[&_p]:mb-3.5 [&_p:last-child]:mb-0 ' +
  '[&_h1]:text-2xl [&_h1]:font-bold [&_h1]:tracking-tight [&_h1]:mt-5 [&_h1]:mb-2.5 [&_h1]:text-slate-900 dark:[&_h1]:text-white ' +
  '[&_h2]:text-xl [&_h2]:font-semibold [&_h2]:tracking-tight [&_h2]:mt-4 [&_h2]:mb-2 [&_h2]:text-slate-900 dark:[&_h2]:text-slate-50 ' +
  '[&_h3]:text-lg [&_h3]:font-semibold [&_h3]:mt-3.5 [&_h3]:mb-1.5 [&_h3]:text-slate-900 dark:[&_h3]:text-slate-100 ' +
  '[&_h4]:text-base [&_h4]:font-semibold [&_h4]:mt-3 [&_h4]:mb-1.5 ' +
  '[&_blockquote]:px-4 [&_blockquote]:py-2.5 [&_blockquote]:my-3 [&_blockquote]:rounded-lg [&_blockquote]:bg-slate-50 dark:[&_blockquote]:bg-[#0E131D] [&_blockquote]:border [&_blockquote]:border-slate-200 dark:[&_blockquote]:border-slate-700/70 [&_blockquote]:italic [&_blockquote]:text-slate-600 dark:[&_blockquote]:text-slate-300 ' +
  '[&_ul]:list-disc [&_ul]:pl-6 [&_ul]:my-3 [&_ul]:space-y-1.5 ' +
  '[&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:my-3 [&_ol]:space-y-1.5 ' +
  '[&_a]:text-indigo-600 dark:[&_a]:text-indigo-400 [&_a]:underline [&_a]:underline-offset-2 ' +
  "[&_font[size='1']]:text-xs [&_font[size='2']]:text-sm [&_font[size='3']]:text-base [&_font[size='4']]:text-lg [&_font[size='5']]:text-[1.375rem] [&_font[size='6']]:text-[1.75rem] [&_font[size='7']]:text-[2.125rem] " +
  '[&_hr]:my-4 [&_hr]:border-slate-200 dark:[&_hr]:border-slate-700';

export const RichTextDocument: React.FC<RichTextDocumentProps> = ({
  content,
}) => {
  const renderedNodes = useMemo(() => {
    const safeHtml = sanitizeRichHtml(content);
    if (!safeHtml || typeof DOMParser === 'undefined') return null;

    const parser = new DOMParser();
    const doc = parser.parseFromString(safeHtml, 'text/html');
    return Array.from(doc.body.childNodes).map((child, idx) =>
      domNodeToReact(child, `doc-${idx}`)
    );
  }, [content]);

  if (!renderedNodes || renderedNodes.length === 0) return null;

  return <div className={DOCUMENT_PROSE_CLASSES}>{renderedNodes}</div>;
};
