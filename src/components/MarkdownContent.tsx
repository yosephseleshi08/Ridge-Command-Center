import React from 'react';

interface MarkdownContentProps {
  content: string;
  className?: string;
}

function sanitizeHref(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (/^(https?:|mailto:)/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Order matters: code spans, links, bold (** / __), strikethrough (~~), italic (* / _)
  const pattern =
    /(`[^`\n]+`)|(\[([^\]\n]+)\]\(([^)\s]+)\))|(\*\*([^*\n]+)\*\*|__([^_\n]+)__)|(~~([^~\n]+)~~)|(\*([^*\n]+)\*|_([^_\n]+)_)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const key = `${keyPrefix}-${idx++}`;
    if (match[1]) {
      nodes.push(
        <code
          key={key}
          className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-emerald-900 dark:text-emerald-200 font-mono text-[0.85em]"
        >
          {match[1].slice(1, -1)}
        </code>
      );
    } else if (match[2]) {
      const label = match[3];
      const safeHref = sanitizeHref(match[4]);
      if (safeHref) {
        nodes.push(
          <a
            key={key}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-emerald-700 dark:text-emerald-300 underline underline-offset-2 hover:text-emerald-900 dark:hover:text-emerald-100 break-words"
          >
            {label}
          </a>
        );
      } else {
        nodes.push(match[2]);
      }
    } else if (match[5]) {
      const inner = match[6] ?? match[7] ?? '';
      nodes.push(
        <strong
          key={key}
          className="font-semibold text-slate-900 dark:text-slate-100"
        >
          {renderInline(inner, `${key}-b`)}
        </strong>
      );
    } else if (match[8]) {
      nodes.push(
        <del key={key} className="line-through opacity-75">
          {renderInline(match[9], `${key}-s`)}
        </del>
      );
    } else if (match[10]) {
      const inner = match[11] ?? match[12] ?? '';
      nodes.push(
        <em key={key} className="italic">
          {renderInline(inner, `${key}-i`)}
        </em>
      );
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const cells = trimmed
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

function isBlockStart(line: string, nextLine?: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (/^(```|~~~)/.test(trimmed)) return true;
  if (/^#{1,6}\s+/.test(trimmed)) return true;
  if (/^(?:---|\*\*\*|___)\s*$/.test(trimmed)) return true;
  if (/^>\s?/.test(trimmed)) return true;
  if (/^\s*(?:[-*+]|\d+[.)])\s+/.test(line)) return true;
  if (trimmed.includes('|') && nextLine && isTableSeparatorLine(nextLine)) {
    return true;
  }
  return false;
}

interface ListEntry {
  indent: number;
  ordered: boolean;
  checked: boolean | null;
  text: string;
}

export const MarkdownContent: React.FC<MarkdownContentProps> = ({
  content,
  className = '',
}) => {
  const normalized = content.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const blocks: React.ReactNode[] = [];

  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    const fenceMatch = trimmed.match(/^(```|~~~)\s*([a-zA-Z0-9_-]+)?/);
    if (fenceMatch) {
      const fence = fenceMatch[1];
      const lang = fenceMatch[2] || '';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence)) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <div
          key={`blk-${blockKey++}`}
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-900 dark:bg-[#080A0E] text-slate-100 overflow-hidden"
        >
          {lang && (
            <div className="px-3 py-1 text-[11px] font-mono uppercase tracking-wider text-slate-400 border-b border-slate-800 bg-slate-950/60">
              {lang}
            </div>
          )}
          <pre className="p-3 overflow-x-auto text-xs sm:text-[13px] leading-relaxed font-mono">
            <code>{codeLines.join('\n')}</code>
          </pre>
        </div>
      );
      continue;
    }

    // Heading
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const key = `blk-${blockKey++}`;
      const rendered = renderInline(text, key);
      if (level === 1) {
        blocks.push(
          <h1
            key={key}
            className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 pt-1"
          >
            {rendered}
          </h1>
        );
      } else if (level === 2) {
        blocks.push(
          <h2
            key={key}
            className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 pt-1"
          >
            {rendered}
          </h2>
        );
      } else if (level === 3) {
        blocks.push(
          <h3
            key={key}
            className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 pt-0.5"
          >
            {rendered}
          </h3>
        );
      } else {
        blocks.push(
          <h4
            key={key}
            className="text-sm font-semibold text-slate-800 dark:text-slate-200"
          >
            {rendered}
          </h4>
        );
      }
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(?:---|\*\*\*|___)\s*$/.test(trimmed)) {
      blocks.push(
        <hr
          key={`blk-${blockKey++}`}
          className="border-t border-emerald-200/80 dark:border-emerald-800/50 my-2"
        />
      );
      i++;
      continue;
    }

    // Table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      const headers = splitTableRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|')) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      const key = `blk-${blockKey++}`;
      blocks.push(
        <div
          key={key}
          className="overflow-x-auto rounded-lg border border-emerald-200/80 dark:border-emerald-800/60"
        >
          <table className="w-full text-left text-xs sm:text-sm border-collapse">
            <thead className="bg-emerald-100/60 dark:bg-emerald-950/50 text-slate-900 dark:text-slate-100">
              <tr>
                {headers.map((h, hIdx) => (
                  <th
                    key={`${key}-h-${hIdx}`}
                    className="px-3 py-2 font-semibold border-b border-emerald-200/80 dark:border-emerald-800/60"
                  >
                    {renderInline(h, `${key}-h-${hIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-100 dark:divide-emerald-900/40 bg-white/80 dark:bg-[#0B0D12]/60">
              {rows.map((row, rIdx) => (
                <tr key={`${key}-r-${rIdx}`}>
                  {headers.map((_, cIdx) => (
                    <td
                      key={`${key}-r-${rIdx}-c-${cIdx}`}
                      className="px-3 py-2 text-slate-700 dark:text-slate-300 align-top"
                    >
                      {renderInline(row[cIdx] ?? '', `${key}-c-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Blockquote
    if (/^>\s?/.test(trimmed)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      const key = `blk-${blockKey++}`;
      blocks.push(
        <blockquote
          key={key}
          className="pl-3.5 py-1 border-l-3 border-emerald-400 dark:border-emerald-600 text-slate-700 dark:text-slate-300 italic space-y-1"
        >
          {quoteLines.map((qLine, qIdx) => (
            <p key={`${key}-q-${qIdx}`} className="text-sm leading-relaxed">
              {renderInline(qLine, `${key}-q-${qIdx}`)}
            </p>
          ))}
        </blockquote>
      );
      continue;
    }

    // List (unordered, ordered, or task list)
    const listMatch = line.match(/^(\s*)(?:([-*+])|(\d+)[.)])\s+(.+)$/);
    if (listMatch) {
      const entries: ListEntry[] = [];
      while (i < lines.length) {
        const m = lines[i].match(/^(\s*)(?:([-*+])|(\d+)[.)])\s+(.+)$/);
        if (!m) break;
        const indent = m[1].replace(/\t/g, '  ').length;
        const ordered = Boolean(m[3]);
        let itemText = m[4];
        let checked: boolean | null = null;
        const chk = itemText.match(/^\[([ xX])\]\s+(.*)$/);
        if (chk) {
          checked = chk[1].toLowerCase() === 'x';
          itemText = chk[2];
        }
        entries.push({ indent, ordered, checked, text: itemText });
        i++;
      }

      const key = `blk-${blockKey++}`;
      const minIndent = Math.min(...entries.map((e) => e.indent));
      const primaryOrdered = entries[0]?.ordered ?? false;
      const ListTag = primaryOrdered ? 'ol' : 'ul';

      blocks.push(
        <ListTag
          key={key}
          className={`space-y-1.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200 ${
            primaryOrdered ? 'list-decimal pl-5' : 'pl-4'
          }`}
        >
          {entries.map((entry, eIdx) => {
            const depth = Math.min(3, Math.floor((entry.indent - minIndent) / 2));
            return (
              <li
                key={`${key}-li-${eIdx}`}
                style={depth > 0 ? { marginLeft: `${depth * 1}rem` } : undefined}
                className={
                  entry.checked !== null
                    ? 'list-none -ml-4 flex items-start gap-2'
                    : primaryOrdered
                      ? 'pl-1'
                      : 'list-disc'
                }
              >
                {entry.checked !== null && (
                  <span
                    aria-hidden="true"
                    className={`mt-1 w-3.5 h-3.5 rounded border inline-flex items-center justify-center text-[10px] shrink-0 ${
                      entry.checked
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'border-slate-400 dark:border-slate-600 bg-white dark:bg-[#0B0D12]'
                    }`}
                  >
                    {entry.checked ? '✓' : ''}
                  </span>
                )}
                <span className="break-words">
                  {renderInline(entry.text, `${key}-li-${eIdx}`)}
                </span>
              </li>
            );
          })}
        </ListTag>
      );
      continue;
    }

    // Paragraph (collect consecutive non-empty, non-block lines so plain text wraps & preserves line breaks cleanly)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      (paraLines.length === 0 || !isBlockStart(lines[i], lines[i + 1]))
    ) {
      paraLines.push(lines[i]);
      i++;
    }

    const key = `blk-${blockKey++}`;
    blocks.push(
      <p
        key={key}
        className="text-sm leading-relaxed text-slate-800 dark:text-slate-200 break-words"
      >
        {paraLines.map((pLine, pIdx) => (
          <React.Fragment key={`${key}-p-${pIdx}`}>
            {pIdx > 0 && <br />}
            {renderInline(pLine, `${key}-p-${pIdx}`)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return <div className={`space-y-3 ${className}`}>{blocks}</div>;
};
