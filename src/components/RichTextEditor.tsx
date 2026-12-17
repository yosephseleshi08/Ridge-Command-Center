import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Baseline,
  Bold,
  Check,
  Highlighter,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListOrdered,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Underline,
  Undo2,
  Unlink,
  X,
} from 'lucide-react';
import {
  isSafeUrl,
  populateEditableFromSanitizedContent,
  richHtmlToPlainText,
  sanitizeRichHtml,
} from '../services/richText';
import { DOCUMENT_PROSE_CLASSES } from './RichTextDocument';

interface RichTextEditorProps {
  editorKey: string;
  initialContent: string;
  placeholder?: string;
  ariaLabel?: string;
  onChange: (sanitizedHtml: string) => void;
}

interface ToolbarFormats {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikeThrough: boolean;
  unorderedList: boolean;
  orderedList: boolean;
  alignLeft: boolean;
  alignCenter: boolean;
  alignRight: boolean;
  alignJustify: boolean;
  blockTag: string;
  fontSize: string;
}

const TEXT_COLOR_SWATCHES = [
  { label: 'Slate', hex: '#334155' },
  { label: 'Charcoal', hex: '#0f172a' },
  { label: 'Silver', hex: '#cbd5e1' },
  { label: 'Crimson', hex: '#dc2626' },
  { label: 'Amber', hex: '#d97706' },
  { label: 'Emerald', hex: '#059669' },
  { label: 'Sky', hex: '#0284c7' },
  { label: 'Indigo', hex: '#4f46e5' },
  { label: 'Violet', hex: '#7c3aed' },
  { label: 'Rose', hex: '#e11d48' },
];

const HIGHLIGHT_SWATCHES = [
  { label: 'Yellow', hex: '#fef08a' },
  { label: 'Mint', hex: '#bbf7d0' },
  { label: 'Cyan', hex: '#bae6fd' },
  { label: 'Lavender', hex: '#ddd6fe' },
  { label: 'Rose', hex: '#fecdd3' },
  { label: 'Amber Tint', hex: '#fde68a' },
];

const DEFAULT_FORMATS: ToolbarFormats = {
  bold: false,
  italic: false,
  underline: false,
  strikeThrough: false,
  unorderedList: false,
  orderedList: false,
  alignLeft: true,
  alignCenter: false,
  alignRight: false,
  alignJustify: false,
  blockTag: 'p',
  fontSize: '3',
};

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  editorKey,
  initialContent,
  placeholder = 'Write confidential notes, findings, records, or evidence details...',
  ariaLabel = 'File content editor',
  onChange,
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);

  const [formats, setFormats] = useState<ToolbarFormats>(DEFAULT_FORMATS);
  const [isEmpty, setIsEmpty] = useState(
    () => richHtmlToPlainText(initialContent).length === 0
  );
  const [openPopover, setOpenPopover] = useState<
    'text-color' | 'highlight' | 'link' | null
  >(null);
  const [activeTextColor, setActiveTextColor] = useState('#4f46e5');
  const [activeHighlightColor, setActiveHighlightColor] = useState('#fef08a');
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);

  // Safely populate editor DOM when editorKey changes
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    populateEditableFromSanitizedContent(el, initialContent);
    setIsEmpty(richHtmlToPlainText(el.innerHTML).length === 0);
    setOpenPopover(null);
    setLinkError(null);
    try {
      document.execCommand('styleWithCSS', false, 'false');
    } catch {
      // Ignore if unsupported
    }
  }, [editorKey, initialContent]);

  const emitSanitizedChange = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const sanitized = sanitizeRichHtml(el.innerHTML);
    setIsEmpty(richHtmlToPlainText(sanitized).length === 0);
    onChange(sanitized);
  }, [onChange]);

  const saveCurrentSelection = useCallback(() => {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (el.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
    }
  }, []);

  const restoreSavedSelection = useCallback(() => {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el) return;
    el.focus();
    if (sel && savedRangeRef.current) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
  }, []);

  const syncToolbarStates = useCallback(() => {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0) return;
    if (!el.contains(sel.anchorNode)) return;

    saveCurrentSelection();

    let blockTag = 'p';
    try {
      const rawBlock = (document.queryCommandValue('formatBlock') || '')
        .toLowerCase()
        .replace(/[<>]/g, '');
      if (['h1', 'h2', 'h3', 'blockquote', 'p', 'div'].includes(rawBlock)) {
        blockTag = rawBlock === 'div' ? 'p' : rawBlock;
      }
    } catch {
      blockTag = 'p';
    }

    let fontSize = '3';
    try {
      const rawSize = String(document.queryCommandValue('fontSize') || '');
      if (['1', '2', '3', '4', '5', '6', '7'].includes(rawSize)) {
        fontSize = rawSize;
      }
    } catch {
      fontSize = '3';
    }

    const q = (cmd: string) => {
      try {
        return document.queryCommandState(cmd);
      } catch {
        return false;
      }
    };

    setFormats({
      bold: q('bold'),
      italic: q('italic'),
      underline: q('underline'),
      strikeThrough: q('strikeThrough'),
      unorderedList: q('insertUnorderedList'),
      orderedList: q('insertOrderedList'),
      alignLeft: q('justifyLeft'),
      alignCenter: q('justifyCenter'),
      alignRight: q('justifyRight'),
      alignJustify: q('justifyFull'),
      blockTag,
      fontSize,
    });
  }, [saveCurrentSelection]);

  useEffect(() => {
    document.addEventListener('selectionchange', syncToolbarStates);
    return () =>
      document.removeEventListener('selectionchange', syncToolbarStates);
  }, [syncToolbarStates]);

  const runCommand = (command: string, value?: string) => {
    restoreSavedSelection();
    try {
      document.execCommand(command, false, value);
    } catch {
      // Command unsupported
    }
    emitSanitizedChange();
    syncToolbarStates();
  };

  const handleClearFormatting = () => {
    restoreSavedSelection();
    try {
      document.execCommand('removeFormat', false);
      document.execCommand('unlink', false);
      document.execCommand('formatBlock', false, 'p');
    } catch {
      // Ignore
    }
    emitSanitizedChange();
    syncToolbarStates();
  };

  const handleApplyTextColor = (color: string | null) => {
    restoreSavedSelection();
    if (color === null) {
      try {
        document.execCommand('removeFormat', false);
      } catch {
        // Ignore
      }
    } else {
      setActiveTextColor(color);
      try {
        document.execCommand('foreColor', false, color);
      } catch {
        // Ignore
      }
    }
    setOpenPopover(null);
    emitSanitizedChange();
    syncToolbarStates();
  };

  const handleApplyHighlight = (color: string | null) => {
    restoreSavedSelection();
    try {
      if (color === null) {
        document.execCommand('hiliteColor', false, 'transparent');
      } else {
        setActiveHighlightColor(color);
        document.execCommand('hiliteColor', false, color);
      }
    } catch {
      // Ignore
    }
    setOpenPopover(null);
    emitSanitizedChange();
    syncToolbarStates();
  };

  const handleApplyLink = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = linkUrlInput.trim();
    const candidate =
      raw && !/^(https?:\/\/|mailto:)/i.test(raw) ? `https://${raw}` : raw;
    if (!candidate || !isSafeUrl(candidate)) {
      setLinkError('Enter a valid https://, http://, or mailto: link.');
      return;
    }
    restoreSavedSelection();
    try {
      document.execCommand('createLink', false, candidate);
    } catch {
      // Ignore
    }
    setLinkUrlInput('');
    setLinkError(null);
    setOpenPopover(null);
    emitSanitizedChange();
    syncToolbarStates();
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const html = e.clipboardData.getData('text/html');
    const plain = e.clipboardData.getData('text/plain');
    if (html) {
      e.preventDefault();
      const safe = sanitizeRichHtml(html);
      try {
        document.execCommand('insertHTML', false, safe);
      } catch {
        document.execCommand('insertText', false, plain);
      }
      emitSanitizedChange();
      return;
    }
    if (plain) {
      e.preventDefault();
      document.execCommand('insertText', false, plain);
      emitSanitizedChange();
    }
  };

  const btnClass = (active = false) =>
    `p-1.5 rounded-md transition-colors shrink-0 ${
      active
        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800'
    }`;

  return (
    <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700/80 shadow-sm dark:shadow-none">
      {/* Word-Style Rich-Text Formatting Toolbar (Visible ONLY in Edit Mode) */}
      <div className="bg-slate-50/95 dark:bg-[#101520] border-b border-slate-200 dark:border-slate-700/80 px-2.5 py-2 space-y-2">
        <div className="flex flex-wrap items-center gap-1">
          {/* Undo / Redo */}
          <div className="flex items-center gap-0.5 pr-1.5 border-r border-slate-200 dark:border-slate-700/80">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runCommand('undo')}
              title="Undo"
              aria-label="Undo"
              className={btnClass()}
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runCommand('redo')}
              title="Redo"
              aria-label="Redo"
              className={btnClass()}
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Paragraph / Heading Style */}
          <div className="flex items-center gap-1.5 px-1 pr-1.5 border-r border-slate-200 dark:border-slate-700/80">
            <select
              aria-label="Paragraph style"
              title="Text style"
              value={formats.blockTag}
              onMouseDown={() => saveCurrentSelection()}
              onChange={(e) => runCommand('formatBlock', e.target.value)}
              className="px-2 py-1 rounded-md text-xs font-medium bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none"
            >
              <option value="p">Normal</option>
              <option value="h1">Heading 1</option>
              <option value="h2">Heading 2</option>
              <option value="h3">Heading 3</option>
              <option value="blockquote">Quote</option>
            </select>

            <select
              aria-label="Font size"
              title="Font size"
              value={formats.fontSize}
              onMouseDown={() => saveCurrentSelection()}
              onChange={(e) => runCommand('fontSize', e.target.value)}
              className="px-2 py-1 rounded-md text-xs font-medium bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none"
            >
              <option value="2">Small</option>
              <option value="3">Normal</option>
              <option value="4">Medium</option>
              <option value="5">Large</option>
              <option value="6">XL</option>
              <option value="7">Huge</option>
            </select>
          </div>

          {/* Bold, Italic, Underline, Strikethrough */}
          <div className="flex items-center gap-0.5 px-1 pr-1.5 border-r border-slate-200 dark:border-slate-700/80">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runCommand('bold')}
              title="Bold"
              aria-label="Bold"
              aria-pressed={formats.bold}
              className={btnClass(formats.bold)}
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runCommand('italic')}
              title="Italic"
              aria-label="Italic"
              aria-pressed={formats.italic}
              className={btnClass(formats.italic)}
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runCommand('underline')}
              title="Underline"
              aria-label="Underline"
              aria-pressed={formats.underline}
              className={btnClass(formats.underline)}
            >
              <Underline className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runCommand('strikeThrough')}
              title="Strikethrough"
              aria-label="Strikethrough"
              aria-pressed={formats.strikeThrough}
              className={btnClass(formats.strikeThrough)}
            >
              <Strikethrough className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Text Color & Highlight Color */}
          <div className="relative flex items-center gap-0.5 px-1 pr-1.5 border-r border-slate-200 dark:border-slate-700/80">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                saveCurrentSelection();
              }}
              onClick={() =>
                setOpenPopover((p) =>
                  p === 'text-color' ? null : 'text-color'
                )
              }
              title="Text color"
              aria-label="Text color"
              className={`${btnClass(openPopover === 'text-color')} flex flex-col items-center`}
            >
              <Baseline className="w-3.5 h-3.5" />
              <span
                className="w-3.5 h-0.5 rounded-full mt-0.5"
                style={{ backgroundColor: activeTextColor }}
              />
            </button>

            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                saveCurrentSelection();
              }}
              onClick={() =>
                setOpenPopover((p) => (p === 'highlight' ? null : 'highlight'))
              }
              title="Highlight color"
              aria-label="Highlight color"
              className={`${btnClass(openPopover === 'highlight')} flex flex-col items-center`}
            >
              <Highlighter className="w-3.5 h-3.5" />
              <span
                className="w-3.5 h-0.5 rounded-full mt-0.5"
                style={{ backgroundColor: activeHighlightColor }}
              />
            </button>

            {openPopover === 'text-color' && (
              <div className="absolute top-full left-0 mt-1.5 z-30 p-2.5 rounded-xl bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-700 shadow-xl w-52 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <span>Text Color</span>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleApplyTextColor(null)}
                    className="hover:text-slate-900 dark:hover:text-white underline"
                  >
                    Default
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {TEXT_COLOR_SWATCHES.map((swatch) => (
                    <button
                      key={swatch.hex}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleApplyTextColor(swatch.hex)}
                      title={swatch.label}
                      aria-label={`Text color ${swatch.label}`}
                      className="w-6 h-6 rounded-full border border-slate-200 dark:border-slate-700 hover:scale-110 transition-transform"
                      style={{ backgroundColor: swatch.hex }}
                    />
                  ))}
                  <label
                    title="Custom text color"
                    className="w-6 h-6 rounded-full border border-dashed border-slate-400 flex items-center justify-center cursor-pointer hover:border-slate-700 dark:hover:border-slate-200"
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full"
                      style={{ backgroundColor: activeTextColor }}
                    />
                    <input
                      type="color"
                      value={activeTextColor}
                      onChange={(e) => handleApplyTextColor(e.target.value)}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>
            )}

            {openPopover === 'highlight' && (
              <div className="absolute top-full left-0 mt-1.5 z-30 p-2.5 rounded-xl bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-700 shadow-xl w-52 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <span>Highlight</span>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleApplyHighlight(null)}
                    className="hover:text-slate-900 dark:hover:text-white underline"
                  >
                    Clear
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {HIGHLIGHT_SWATCHES.map((swatch) => (
                    <button
                      key={swatch.hex}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleApplyHighlight(swatch.hex)}
                      title={swatch.label}
                      aria-label={`Highlight ${swatch.label}`}
                      className="w-6 h-6 rounded-full border border-slate-200 dark:border-slate-700 hover:scale-110 transition-transform"
                      style={{ backgroundColor: swatch.hex }}
                    />
                  ))}
                  <label
                    title="Custom highlight color"
                    className="w-6 h-6 rounded-full border border-dashed border-slate-400 flex items-center justify-center cursor-pointer hover:border-slate-700 dark:hover:border-slate-200"
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full"
                      style={{ backgroundColor: activeHighlightColor }}
                    />
                    <input
                      type="color"
                      value={activeHighlightColor}
                      onChange={(e) => handleApplyHighlight(e.target.value)}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Alignment */}
          <div className="flex items-center gap-0.5 px-1 pr-1.5 border-r border-slate-200 dark:border-slate-700/80">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runCommand('justifyLeft')}
              title="Align left"
              aria-label="Align left"
              aria-pressed={formats.alignLeft}
              className={btnClass(formats.alignLeft)}
            >
              <AlignLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runCommand('justifyCenter')}
              title="Align center"
              aria-label="Align center"
              aria-pressed={formats.alignCenter}
              className={btnClass(formats.alignCenter)}
            >
              <AlignCenter className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runCommand('justifyRight')}
              title="Align right"
              aria-label="Align right"
              aria-pressed={formats.alignRight}
              className={btnClass(formats.alignRight)}
            >
              <AlignRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runCommand('justifyFull')}
              title="Justify"
              aria-label="Justify"
              aria-pressed={formats.alignJustify}
              className={btnClass(formats.alignJustify)}
            >
              <AlignJustify className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Lists & Indent */}
          <div className="flex items-center gap-0.5 px-1 pr-1.5 border-r border-slate-200 dark:border-slate-700/80">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runCommand('insertUnorderedList')}
              title="Bulleted list"
              aria-label="Bulleted list"
              aria-pressed={formats.unorderedList}
              className={btnClass(formats.unorderedList)}
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runCommand('insertOrderedList')}
              title="Numbered list"
              aria-label="Numbered list"
              aria-pressed={formats.orderedList}
              className={btnClass(formats.orderedList)}
            >
              <ListOrdered className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runCommand('outdent')}
              title="Decrease indent"
              aria-label="Decrease indent"
              className={btnClass()}
            >
              <IndentDecrease className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runCommand('indent')}
              title="Increase indent"
              aria-label="Increase indent"
              className={btnClass()}
            >
              <IndentIncrease className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Link & Clear Formatting */}
          <div className="flex items-center gap-0.5 pl-1">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                saveCurrentSelection();
              }}
              onClick={() => {
                setLinkError(null);
                setOpenPopover((p) => (p === 'link' ? null : 'link'));
              }}
              title="Insert link"
              aria-label="Insert link"
              className={btnClass(openPopover === 'link')}
            >
              <Link2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runCommand('unlink')}
              title="Remove link"
              aria-label="Remove link"
              className={btnClass()}
            >
              <Unlink className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleClearFormatting}
              title="Clear formatting"
              aria-label="Clear formatting"
              className={btnClass()}
            >
              <RemoveFormatting className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Inline Link Input Bar */}
        {openPopover === 'link' && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-700/80">
            <input
              type="url"
              value={linkUrlInput}
              onChange={(e) => setLinkUrlInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleApplyLink(e);
                } else if (e.key === 'Escape') {
                  setOpenPopover(null);
                }
              }}
              autoFocus
              placeholder="Paste URL (https://example.com)..."
              className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg text-xs bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-400"
            />
            <button
              type="button"
              onClick={(e) => handleApplyLink(e)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Apply</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setOpenPopover(null);
                setLinkError(null);
              }}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              aria-label="Close link input"
            >
              <X className="w-3.5 h-3.5" />
            </button>
            {linkError && (
              <p className="w-full text-[11px] text-rose-600 dark:text-rose-400">
                {linkError}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Document / Paper Surface */}
      <div className="relative bg-white dark:bg-[#161B26] px-6 py-6 sm:px-8 sm:py-7 min-h-[340px]">
        {isEmpty && (
          <p className="pointer-events-none absolute top-6 left-6 sm:top-7 sm:left-8 right-6 text-[15px] sm:text-base text-slate-400 dark:text-slate-500">
            {placeholder}
          </p>
        )}
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label={ariaLabel}
          onInput={emitSanitizedChange}
          onPaste={handlePaste}
          onKeyUp={syncToolbarStates}
          onMouseUp={syncToolbarStates}
          onBlur={() => {
            saveCurrentSelection();
            emitSanitizedChange();
          }}
          className={`min-h-[290px] focus:outline-none ${DOCUMENT_PROSE_CLASSES}`}
        />
      </div>
    </div>
  );
};
