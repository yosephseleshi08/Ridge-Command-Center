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
  category?: string;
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

interface MarkdownSectionBlock {
  level: number;
  headerTitle: string | null;
  lines: string[];
}

interface TopLevelBullet {
  indent: number;
  rawText: string;
  hasCheckbox: boolean;
  nestedLines: string[];
}

function getIndentWidth(line: string): number {
  const expanded = line.replace(/\t/g, '  ');
  const match = expanded.match(/^(\s*)/);
  return match ? match[1].length : 0;
}

function stripBulletAndCheckbox(rawContent: string): {
  text: string;
  hasCheckbox: boolean;
} {
  const checkboxMatch = rawContent.match(/^\[([ xX])\]\s+(.+)$/);
  if (checkboxMatch) {
    return { text: checkboxMatch[2].trim(), hasCheckbox: true };
  }
  return { text: rawContent.trim(), hasCheckbox: false };
}

function splitSections(markdown: string): MarkdownSectionBlock[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const sections: MarkdownSectionBlock[] = [];
  let current: MarkdownSectionBlock = {
    level: 0,
    headerTitle: null,
    lines: [],
  };
  let inCodeFence = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (/^(```|~~~)/.test(trimmed)) {
      inCodeFence = !inCodeFence;
      current.lines.push(rawLine);
      continue;
    }

    if (!inCodeFence) {
      const headerMatch = trimmed.match(/^(#{1,6})\s+(.+?)\s*#*$/);
      if (headerMatch && headerMatch[2].trim()) {
        if (current.headerTitle !== null || current.lines.length > 0) {
          sections.push(current);
        }
        current = {
          level: headerMatch[1].length,
          headerTitle: cleanChecklistHeader(headerMatch[2]),
          lines: [],
        };
        continue;
      }
    }

    current.lines.push(rawLine);
  }

  if (current.headerTitle !== null || current.lines.length > 0) {
    sections.push(current);
  }

  return sections;
}

function extractBulletTitleAndDescription(
  rawText: string,
  nestedLines: string[]
): { title: string; description: string } {
  let title = '';
  let inlineDesc = '';

  const boldLeadMatch = rawText.match(/^\*\*([\s\S]+?)\*\*\s*(.*)$/);
  if (boldLeadMatch) {
    const boldClean = cleanInlineMarkdown(boldLeadMatch[1]);
    const restRaw = boldLeadMatch[2].trim();
    const restClean = cleanInlineMarkdown(restRaw);

    if (!restClean) {
      title =
        nestedLines.length > 0 && boldClean.endsWith(':')
          ? boldClean.slice(0, -1).trim()
          : boldClean;
    } else if (boldClean.endsWith(':')) {
      title = boldClean.slice(0, -1).trim();
      inlineDesc = restClean;
    } else if (
      /[.!?]["'”’)]?$/.test(boldClean) &&
      /^[A-Z0-9"'“(]/.test(restClean)
    ) {
      title = boldClean;
      inlineDesc = restClean;
    } else {
      title = cleanInlineMarkdown(rawText);
    }
  } else {
    title = cleanInlineMarkdown(rawText);
    if (nestedLines.length > 0 && title.endsWith(':')) {
      title = title.slice(0, -1).trim();
    }
  }

  const formattedNested = nestedLines
    .map((line) => {
      const listMatch = line.match(/^\s*(?:[-*+]|\d+[.)])\s+(.+)$/);
      if (listMatch) {
        const { text } = stripBulletAndCheckbox(listMatch[1]);
        const cleaned = cleanInlineMarkdown(text);
        return cleaned ? `- ${cleaned}` : '';
      }
      return cleanInlineMarkdown(line.trim());
    })
    .filter(Boolean);

  const description = [inlineDesc, ...formattedNested]
    .filter(Boolean)
    .join('\n')
    .trim();

  return { title: title || cleanInlineMarkdown(rawText), description };
}

function collectSectionElements(lines: string[]): {
  topBullets: TopLevelBullet[];
  proseLines: string[];
} {
  const topBullets: TopLevelBullet[] = [];
  const proseLines: string[] = [];
  let currentBullet: TopLevelBullet | null = null;
  let baseIndent: number | null = null;
  let inCodeFence = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (/^(```|~~~)/.test(trimmed)) {
      inCodeFence = !inCodeFence;
      if (currentBullet) {
        currentBullet.nestedLines.push(rawLine);
      } else {
        proseLines.push(rawLine);
      }
      continue;
    }

    if (!inCodeFence) {
      const listMatch = rawLine.match(/^\s*(?:[-*+]|\d+[.)])\s+(.+)$/);
      if (listMatch) {
        const indent = getIndentWidth(rawLine);
        const { text, hasCheckbox } = stripBulletAndCheckbox(listMatch[1]);

        if (currentBullet && baseIndent !== null && indent > baseIndent) {
          currentBullet.nestedLines.push(rawLine);
        } else {
          if (baseIndent === null || indent < baseIndent) {
            baseIndent = indent;
          }
          currentBullet = {
            indent,
            rawText: text,
            hasCheckbox,
            nestedLines: [],
          };
          topBullets.push(currentBullet);
        }
        continue;
      }
    }

    if (!trimmed) {
      if (currentBullet) {
        // Blank line ends association with indented continuation only if next non-empty is not indented
        continue;
      }
      proseLines.push(rawLine);
      continue;
    }

    const indent = getIndentWidth(rawLine);
    if (currentBullet && baseIndent !== null && indent > baseIndent) {
      currentBullet.nestedLines.push(rawLine);
    } else {
      currentBullet = null;
      proseLines.push(rawLine);
    }
  }

  return { topBullets, proseLines };
}

function looksLikePhaseOrGroupHeader(title: string): boolean {
  return /^(?:phase|stage|part|section|module|step|chapter|category)\b/i.test(
    title.trim()
  );
}

export function parseMarkdownQuestions(
  markdown: string
): ParsedQuestionDraft[] {
  const sections = splitSections(markdown);
  const results: ParsedQuestionDraft[] = [];

  // Track active heading hierarchy by level (1..6) for categorizing child header questions
  const headingStack: Array<{ level: number; title: string; hasOwnContent: boolean }> =
    [];

  // Count how many container-only headers exist (e.g. `# Phase 1`, `# Phase 2`)
  const containerHeaderCount = sections.filter((s) => {
    if (!s.headerTitle) return false;
    const { topBullets, proseLines } = collectSectionElements(s.lines);
    return topBullets.length === 0 && proseLines.join('').trim() === '';
  }).length;

  for (const section of sections) {
    const { topBullets, proseLines } = collectSectionElements(section.lines);
    const proseText = proseLines.join('\n').trim();

    if (section.headerTitle === null) {
      // Unheaded top-level content: keep '?' questions, or all checkbox/list items if none end with '?'
      const hasAnyQuestionMark = topBullets.some((b) =>
        cleanInlineMarkdown(b.rawText).endsWith('?')
      );
      const selectedBullets = hasAnyQuestionMark
        ? topBullets.filter((b) => cleanInlineMarkdown(b.rawText).endsWith('?'))
        : topBullets;

      for (const bullet of selectedBullets) {
        const { title, description } = extractBulletTitleAndDescription(
          bullet.rawText,
          bullet.nestedLines
        );
        if (!title) continue;
        results.push({
          id: `imp_q_${crypto.randomUUID()}`,
          title,
          description,
          source: 'bullet',
          selected: true,
        });
      }
      continue;
    }

    const headerTitle = section.headerTitle;

    // Maintain parent heading stack
    while (
      headingStack.length > 0 &&
      headingStack[headingStack.length - 1].level >= section.level
    ) {
      headingStack.pop();
    }

    const hasListItems = topBullets.length > 0;
    const hasProse = proseText.length > 0;

    if (!hasListItems && !hasProse) {
      // Empty container header (e.g. document title or parent Phase heading)
      headingStack.push({
        level: section.level,
        title: headerTitle,
        hasOwnContent: false,
      });
      continue;
    }

    // If this header itself is a Phase/Category container for a list of items
    // (any non-'?' heading containing list items, OR a '?' heading whose bullets are also '?'/checkboxes)
    const allBulletsAreQuestionsOrChecks =
      hasListItems &&
      topBullets.every(
        (b) => b.hasCheckbox || cleanInlineMarkdown(b.rawText).endsWith('?')
      );

    if (
      hasListItems &&
      (!headerTitle.endsWith('?') || allBulletsAreQuestionsOrChecks)
    ) {
      headingStack.push({
        level: section.level,
        title: headerTitle,
        hasOwnContent: true,
      });

      for (const bullet of topBullets) {
        const { title, description } = extractBulletTitleAndDescription(
          bullet.rawText,
          bullet.nestedLines
        );
        if (!title) continue;
        results.push({
          id: `imp_q_${crypto.randomUUID()}`,
          title,
          description,
          category: headerTitle,
          source: 'bullet',
          selected: true,
        });
      }
      continue;
    }

    // Otherwise, the header itself is a Question card with prose (and optional non-question bullets) as its Yellow Description
    const parentGroup = [...headingStack]
      .reverse()
      .find(
        (h) =>
          !h.hasOwnContent &&
          (looksLikePhaseOrGroupHeader(h.title) || containerHeaderCount >= 2)
      );

    const combinedDescriptionLines: string[] = [];
    if (proseText) {
      combinedDescriptionLines.push(cleanInlineMarkdown(proseText));
    }
    for (const bullet of topBullets) {
      const cleaned = cleanInlineMarkdown(bullet.rawText);
      if (cleaned) combinedDescriptionLines.push(`- ${cleaned}`);
      for (const nested of bullet.nestedLines) {
        const nestedClean = cleanInlineMarkdown(nested.trim());
        if (nestedClean) combinedDescriptionLines.push(`  ${nestedClean}`);
      }
    }

    headingStack.push({
      level: section.level,
      title: headerTitle,
      hasOwnContent: true,
    });

    results.push({
      id: `imp_q_${crypto.randomUUID()}`,
      title: headerTitle,
      description: combinedDescriptionLines.join('\n').trim(),
      category: parentGroup?.title,
      source: 'header',
      selected: true,
    });
  }

  return results;
}
