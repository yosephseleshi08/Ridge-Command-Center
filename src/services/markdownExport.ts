import JSZip from 'jszip';
import type { QuestionItem } from '../types/vault';

export interface QuestionMarkdownExportOptions {
  includeDescription?: boolean;
  includeAnswer?: boolean;
  includeStatus?: boolean;
}

const DEFAULT_OPTIONS: Required<QuestionMarkdownExportOptions> = {
  includeDescription: true,
  includeAnswer: true,
  includeStatus: true,
};

export function sanitizeFileName(raw: string, fallback = 'question'): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}

function isAnswered(q: QuestionItem): boolean {
  return q.answered || q.answer.trim().length > 0;
}

function formatQuestionSection(
  q: QuestionItem,
  headingLevel: '#' | '##' | '###',
  opts: Required<QuestionMarkdownExportOptions>,
  includePhaseLine: boolean
): string {
  const lines: string[] = [];
  lines.push(`${headingLevel} ${q.title.trim()}`);

  const metaParts: string[] = [];
  if (includePhaseLine && q.category?.trim()) {
    metaParts.push(`**Phase:** ${q.category.trim()}`);
  }
  if (opts.includeStatus) {
    metaParts.push(
      `**Status:** ${isAnswered(q) ? 'Answered' : 'Unanswered'}`
    );
  }
  if (metaParts.length > 0) {
    lines.push('');
    lines.push(metaParts.join(' · '));
  }

  if (opts.includeDescription && q.description.trim()) {
    lines.push('');
    lines.push(`${headingLevel}# Description`);
    lines.push('');
    lines.push(q.description.trim());
  }

  if (opts.includeAnswer && q.answer.trim()) {
    lines.push('');
    lines.push(`${headingLevel}# Answer`);
    lines.push('');
    lines.push(q.answer.trim());
  }

  return lines.join('\n');
}

export function buildSingleQuestionMarkdown(
  question: QuestionItem,
  options?: QuestionMarkdownExportOptions
): string {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  return `${formatQuestionSection(question, '#', opts, true)}\n`;
}

export function buildQuestionsMarkdown(
  questions: QuestionItem[],
  title: string,
  options?: QuestionMarkdownExportOptions,
  groupByPhase = true
): string {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const lines: string[] = [`# ${title}`, ''];

  if (!groupByPhase) {
    questions.forEach((q, idx) => {
      if (idx > 0) {
        lines.push('');
        lines.push('---');
        lines.push('');
      }
      lines.push(formatQuestionSection(q, '##', opts, false));
    });
    return `${lines.join('\n').trimEnd()}\n`;
  }

  const hasAnyCategory = questions.some((q) => Boolean(q.category?.trim()));
  if (!hasAnyCategory) {
    questions.forEach((q, idx) => {
      if (idx > 0) {
        lines.push('');
        lines.push('---');
        lines.push('');
      }
      lines.push(formatQuestionSection(q, '##', opts, false));
    });
    return `${lines.join('\n').trimEnd()}\n`;
  }

  const groupMap = new Map<string, QuestionItem[]>();
  for (const q of questions) {
    const label = q.category?.trim() || 'General';
    const bucket = groupMap.get(label);
    if (bucket) {
      bucket.push(q);
    } else {
      groupMap.set(label, [q]);
    }
  }

  let firstGroup = true;
  for (const [phaseLabel, items] of groupMap.entries()) {
    if (!firstGroup) {
      lines.push('');
    }
    firstGroup = false;
    lines.push(`## ${phaseLabel}`);
    lines.push('');

    items.forEach((q, idx) => {
      if (idx > 0) {
        lines.push('');
        lines.push('---');
        lines.push('');
      }
      lines.push(formatQuestionSection(q, '###', opts, false));
    });
  }

  return `${lines.join('\n').trimEnd()}\n`;
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadMarkdownFile(
  content: string,
  fileName: string
): void {
  const normalizedName = fileName.endsWith('.md') ? fileName : `${fileName}.md`;
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  triggerBlobDownload(blob, normalizedName);
}

export function downloadSingleQuestionMarkdown(
  question: QuestionItem,
  options?: QuestionMarkdownExportOptions
): void {
  const md = buildSingleQuestionMarkdown(question, options);
  const slug = sanitizeFileName(question.title, 'question');
  downloadMarkdownFile(md, `${slug}.md`);
}

export async function downloadIndividualQuestionsZip(
  questions: QuestionItem[],
  zipBaseName: string,
  options?: QuestionMarkdownExportOptions,
  organizeByPhaseFolders = true
): Promise<void> {
  const zip = new JSZip();
  const usedPaths = new Set<string>();
  const hasCategories =
    organizeByPhaseFolders && questions.some((q) => Boolean(q.category?.trim()));

  questions.forEach((q, idx) => {
    const prefix = String(idx + 1).padStart(2, '0');
    const slug = sanitizeFileName(q.title, `question-${idx + 1}`);
    const folderPrefix = hasCategories
      ? `${sanitizeFileName(q.category?.trim() || 'general', 'general')}/`
      : '';

    let candidatePath = `${folderPrefix}${prefix}-${slug}.md`;
    let suffix = 2;
    while (usedPaths.has(candidatePath)) {
      candidatePath = `${folderPrefix}${prefix}-${slug}-${suffix}.md`;
      suffix += 1;
    }
    usedPaths.add(candidatePath);

    zip.file(candidatePath, buildSingleQuestionMarkdown(q, options));
  });

  const blob = await zip.generateAsync({ type: 'blob' });
  const zipName = zipBaseName.endsWith('.zip')
    ? zipBaseName
    : `${zipBaseName}.zip`;
  triggerBlobDownload(blob, zipName);
}
