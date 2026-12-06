export interface ParsedChecklistTask {
  id: string;
  title: string;
  completed: boolean;
  selected: boolean;
}

export interface ParsedChecklistDraft {
  id: string;
  title: string;
  tasks: ParsedChecklistTask[];
  selected: boolean;
}

export interface ParsedQuestionDraft {
  id: string;
  title: string;
  description: string;
  source: 'header' | 'bullet';
  selected: boolean;
}

export function deriveTitleFromFileName(fileName: string): string {
  const cleaned = fileName.replace(/\.(md|markdown|txt)$/i, '').trim();
  return cleaned || 'Imported Checklist';
}

export async function readMarkdownFile(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    try {
      return await file.text();
    } catch {
      // Fallback to FileReader below
    }
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () =>
      reject(reader.error || new Error('Failed to read Markdown file.'));
    reader.readAsText(file);
  });
}

function cleanInlineMarkdown(raw: string): string {
  return raw
    .replace(/\*\*([\s\S]+?)\*\*/g, '$1')
    .replace(/__([\s\S]+?)__/g, '$1')
    .replace(/(^|\s)\*([^*\n]+)\*(?=$|\s|[.,!?:;])/g, '$1$2')
    .trim();
}

function cleanChecklistHeader(rawHeader: string): string {
  const withoutCheckGlyph = rawHeader
    .replace(/^(?:[☐☑✅✓✗✘]\s*|\[[ xX]\]\s*)+/, '')
    .trim();
  return cleanInlineMarkdown(withoutCheckGlyph) || rawHeader.trim();
}

export function parseMarkdownChecklists(
  markdown: string,
  fileName: string
): ParsedChecklistDraft[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const fallbackTitle = deriveTitleFromFileName(fileName);

  const drafts: ParsedChecklistDraft[] = [];
  let currentDraft: ParsedChecklistDraft | null = null;
  let inCodeFence = false;

  const ensureDraft = (title: string): ParsedChecklistDraft => {
    const draft: ParsedChecklistDraft = {
      id: `imp_chk_${crypto.randomUUID()}`,
      title,
      tasks: [],
      selected: true,
    };
    drafts.push(draft);
    return draft;
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (/^(```|~~~)/.test(trimmed)) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;

    // Markdown header starts a new checklist section
    const headerMatch = trimmed.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (headerMatch && headerMatch[2].trim()) {
      const cleanedTitle = cleanChecklistHeader(headerMatch[2]);
      if (currentDraft && currentDraft.tasks.length === 0) {
        // Previous header had no tasks (e.g. parent document heading); replace its title
        currentDraft.title = cleanedTitle;
      } else {
        currentDraft = ensureDraft(cleanedTitle);
      }
      continue;
    }

    // Markdown list item (- , * , + , 1. , 1) )
    const listMatch = rawLine.match(/^\s*(?:[-*+]|\d+[.)])\s+(.+)$/);
    if (!listMatch) continue;

    let itemText = listMatch[1].trim();
    let completed = false;

    const checkboxMatch = itemText.match(/^\[([ xX])\]\s+(.+)$/);
    if (checkboxMatch) {
      completed = checkboxMatch[1].toLowerCase() === 'x';
      itemText = checkboxMatch[2].trim();
    }

    itemText = cleanInlineMarkdown(itemText);
    if (!itemText) continue;

    if (!currentDraft) {
      currentDraft = ensureDraft(fallbackTitle);
    }

    currentDraft.tasks.push({
      id: `imp_task_${crypto.randomUUID()}`,
      title: itemText,
      completed,
      selected: true,
    });
  }

  // Only keep checklists that actually contain tasks
  return drafts.filter((draft) => draft.tasks.length > 0);
}

function finalizeDescription(lines: string[]): string {
  return lines.join('\n').trim();
}

export function parseMarkdownQuestions(
  markdown: string
): ParsedQuestionDraft[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const results: ParsedQuestionDraft[] = [];

  let inCodeFence = false;
  let activeHeaderItem: ParsedQuestionDraft | null = null;
  let descriptionLines: string[] = [];

  const flushActiveHeader = () => {
    if (activeHeaderItem) {
      activeHeaderItem.description = finalizeDescription(descriptionLines);
      activeHeaderItem = null;
      descriptionLines = [];
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (/^(```|~~~)/.test(trimmed)) {
      inCodeFence = !inCodeFence;
      if (activeHeaderItem) {
        descriptionLines.push(rawLine);
      }
      continue;
    }

    if (!inCodeFence) {
      const headerMatch = trimmed.match(/^(#{1,6})\s+(.+?)\s*#*$/);
      if (headerMatch && headerMatch[2].trim()) {
        flushActiveHeader();
        const draft: ParsedQuestionDraft = {
          id: `imp_q_${crypto.randomUUID()}`,
          title: cleanChecklistHeader(headerMatch[2]),
          description: '',
          source: 'header',
          selected: true,
        };
        results.push(draft);
        activeHeaderItem = draft;
        descriptionLines = [];
        continue;
      }

      const bulletMatch = rawLine.match(
        /^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.+)$/
      );
      if (bulletMatch) {
        const bulletText = cleanInlineMarkdown(bulletMatch[1].trim());
        if (bulletText.endsWith('?')) {
          flushActiveHeader();
          results.push({
            id: `imp_q_${crypto.randomUUID()}`,
            title: bulletText,
            description: '',
            source: 'bullet',
            selected: true,
          });
          continue;
        }
      }
    }

    if (activeHeaderItem) {
      descriptionLines.push(rawLine);
    }
  }

  flushActiveHeader();
  return results;
}
