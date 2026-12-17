import React, {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import {
  CheckSquare,
  FileLock2,
  HelpCircle,
  Image as ImageIcon,
  Lightbulb,
  Lock,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Sun,
  Terminal,
  X,
} from 'lucide-react';
import type {
  AuthStatus,
  ChecklistCollection,
  DecryptedDiaryEntry,
  DecryptedDiaryPayload,
  DiaryEntryRecord,
  DiaryKeyMetadata,
  PromptItem,
  QuestionItem,
  ThemeMode,
  ThoughtItem,
  VaultData,
  VaultImageItem,
  VaultSection,
} from './types/vault';
import { useLocalStorage } from './hooks/useLocalStorage';
import { decryptJsonWithDek } from './services/diaryCrypto';
import { richHtmlToPlainText } from './services/richText';
import {
  fetchVaultData,
  formatDiaryDateLabel,
  getAuthStatus,
  logoutVault,
  saveVaultCollection,
} from './services/vaultApi';
import { VaultAuthGate } from './components/VaultAuthGate';
import { SettingsModal } from './components/SettingsModal';
import { ChecklistSection } from './components/ChecklistSection';
import { QuestionsSection } from './components/QuestionsSection';
import {
  PromptsSection,
  type PromptFocusTarget,
} from './components/PromptsSection';
import { DiarySection } from './components/DiarySection';
import { ImagesSection } from './components/ImagesSection';
import {
  getThoughtDisplayTitle,
  ThoughtsSection,
} from './components/ThoughtsSection';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class VaultErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('My Vault ErrorBoundary:', error, info);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#F8FAFC] dark:bg-[#0B0D12] text-slate-900 dark:text-slate-100">
          <div className="max-w-md w-full rounded-xl bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h1 className="text-lg font-semibold">Something went wrong</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900"
            >
              Reload Vault
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const EMPTY_VAULT_DATA: VaultData = {
  checklists: [],
  questions: [],
  prompts: [],
  diaryEntries: [],
  diaryKeyMeta: null,
  images: [],
  thoughts: [],
};

const NAV_ITEMS: Array<{
  id: VaultSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'checklist', label: 'Checklist', icon: CheckSquare },
  { id: 'questions', label: 'Questions', icon: HelpCircle },
  { id: 'prompts', label: 'Prompts', icon: Terminal },
  { id: 'diary', label: 'Secret File Vault', icon: FileLock2 },
  { id: 'images', label: 'Images', icon: ImageIcon },
  { id: 'thoughts', label: 'Thoughts', icon: Lightbulb },
];

interface SearchHit {
  id: string;
  section: VaultSection;
  sectionLabel: string;
  title: string;
  snippet: string;
  targetId: string;
  promptSubPage?: 'flow' | 'storage';
}

function AppContent() {
  const [theme, setTheme] = useLocalStorage<ThemeMode>('my-vault-theme', 'light');
  const [sidebarCollapsed, setSidebarCollapsed] = useLocalStorage<boolean>(
    'my-vault-sidebar-collapsed',
    false
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [vaultData, setVaultData] = useState<VaultData>(EMPTY_VAULT_DATA);
  const [loadingData, setLoadingData] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<VaultSection>('checklist');
  const [settingsOpen, setSettingsOpen] = useState(false);

  // In-memory only Diary DEK & decrypted cache for Global Search
  const [diaryDek, setDiaryDek] = useState<CryptoKey | null>(null);
  const [decryptedDiaryCache, setDecryptedDiaryCache] = useState<
    DecryptedDiaryEntry[]
  >([]);
  const [unlockDiaryTrigger, setUnlockDiaryTrigger] = useState(0);

  // Global search & focus state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  const [focusedChecklistId, setFocusedChecklistId] = useState<string | null>(
    null
  );
  const [focusedQuestionId, setFocusedQuestionId] = useState<string | null>(
    null
  );
  const [focusedPromptTarget, setFocusedPromptTarget] =
    useState<PromptFocusTarget | null>(null);
  const [focusedDiaryDate, setFocusedDiaryDate] = useState<string | null>(null);
  const [focusedDiaryFileId, setFocusedDiaryFileId] = useState<string | null>(
    null
  );
  const [focusedImageId, setFocusedImageId] = useState<string | null>(null);
  const [focusedThoughtId, setFocusedThoughtId] = useState<string | null>(
    null
  );

  // Debounced collection save timers
  const checklistTimerRef = useRef<number | null>(null);
  const questionTimerRef = useRef<number | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, [setTheme]);

  const loadAuthenticatedVault = useCallback(async () => {
    setLoadingData(true);
    setBootError(null);
    try {
      const data = await fetchVaultData();
      setVaultData(data);
    } catch (err) {
      setBootError(
        err instanceof Error ? err.message : 'Failed to load vault data.'
      );
    } finally {
      setLoadingData(false);
    }
  }, []);

  const refreshAuthAndVault = useCallback(async () => {
    setBootError(null);
    try {
      const status = await getAuthStatus();
      setAuthStatus(status);
      if (status.authenticated) {
        await loadAuthenticatedVault();
      }
    } catch (err) {
      setBootError(
        err instanceof Error ? err.message : 'Could not connect to vault server.'
      );
    }
  }, [loadAuthenticatedVault]);

  useEffect(() => {
    void refreshAuthAndVault();
  }, [refreshAuthAndVault]);

  // Decrypt diary entries in memory only while unlocked so Global Search includes them
  useEffect(() => {
    if (!diaryDek || vaultData.diaryEntries.length === 0) {
      setDecryptedDiaryCache([]);
      return;
    }

    let cancelled = false;
    Promise.all(
      vaultData.diaryEntries.map(async (rec) => {
        try {
          const payload = await decryptJsonWithDek<DecryptedDiaryPayload>(
            diaryDek,
            rec.encryptedPayload
          );
          return {
            id: rec.id,
            date: rec.date,
            colorIndex: rec.colorIndex,
            title: payload.title || '',
            content: payload.content || '',
            images: Array.isArray(payload.images) ? payload.images : [],
            createdAt: rec.createdAt,
            updatedAt: rec.updatedAt,
          } satisfies DecryptedDiaryEntry;
        } catch {
          return null;
        }
      })
    ).then((items) => {
      if (!cancelled) {
        setDecryptedDiaryCache(
          items.filter((x): x is DecryptedDiaryEntry => x !== null)
        );
      }
    });

    return () => {
      cancelled = true;
    };
  }, [diaryDek, vaultData.diaryEntries]);

  // Close search dropdown on outside click
  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(e.target as Node)
      ) {
        setSearchFocused(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, []);

  const persistCollection = useCallback(
    async <
      K extends
        | 'checklists'
        | 'questions'
        | 'prompts'
        | 'diaryEntries'
        | 'diaryKeyMeta'
        | 'images'
        | 'thoughts',
    >(
      key: K,
      value: VaultData[K]
    ) => {
      try {
        setSaveError(null);
        await saveVaultCollection(key, value);
      } catch (err) {
        setSaveError(
          err instanceof Error ? err.message : 'Failed to save changes.'
        );
      }
    },
    []
  );

  const handleSaveChecklists = useCallback(
    (next: ChecklistCollection[], immediate = true) => {
      setVaultData((prev) => ({ ...prev, checklists: next }));
      if (checklistTimerRef.current) {
        window.clearTimeout(checklistTimerRef.current);
      }
      if (immediate) {
        void persistCollection('checklists', next);
      } else {
        checklistTimerRef.current = window.setTimeout(() => {
          void persistCollection('checklists', next);
        }, 350);
      }
    },
    [persistCollection]
  );

  const handleSaveQuestions = useCallback(
    (next: QuestionItem[], immediate = true) => {
      setVaultData((prev) => ({ ...prev, questions: next }));
      if (questionTimerRef.current) {
        window.clearTimeout(questionTimerRef.current);
      }
      if (immediate) {
        void persistCollection('questions', next);
      } else {
        questionTimerRef.current = window.setTimeout(() => {
          void persistCollection('questions', next);
        }, 350);
      }
    },
    [persistCollection]
  );

  const handleSavePrompts = useCallback(
    (next: PromptItem[]) => {
      setVaultData((prev) => ({ ...prev, prompts: next }));
      void persistCollection('prompts', next);
    },
    [persistCollection]
  );

  const handleSaveDiaryEntries = useCallback(
    async (next: DiaryEntryRecord[]) => {
      setVaultData((prev) => ({ ...prev, diaryEntries: next }));
      await persistCollection('diaryEntries', next);
    },
    [persistCollection]
  );

  const handleSaveDiaryKeyMeta = useCallback(
    async (meta: DiaryKeyMetadata) => {
      setVaultData((prev) => ({ ...prev, diaryKeyMeta: meta }));
      await persistCollection('diaryKeyMeta', meta);
    },
    [persistCollection]
  );

  const handleSaveImages = useCallback(
    async (next: VaultImageItem[]) => {
      setVaultData((prev) => ({ ...prev, images: next }));
      await persistCollection('images', next);
    },
    [persistCollection]
  );

  const handleSaveThoughts = useCallback(
    async (next: ThoughtItem[]) => {
      setVaultData((prev) => ({ ...prev, thoughts: next }));
      await persistCollection('thoughts', next);
    },
    [persistCollection]
  );

  const handleLogout = useCallback(async () => {
    await logoutVault().catch(() => undefined);
    setDiaryDek(null);
    setDecryptedDiaryCache([]);
    setVaultData(EMPTY_VAULT_DATA);
    setSettingsOpen(false);
    const status = await getAuthStatus();
    setAuthStatus(status);
  }, []);

  const handleLockDiary = useCallback(() => {
    setDiaryDek(null);
    setDecryptedDiaryCache([]);
  }, []);

  const searchResults = useMemo<SearchHit[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];

    const hits: SearchHit[] = [];

    for (const list of vaultData.checklists) {
      const matchingTask = list.tasks.find((t) =>
        t.title.toLowerCase().includes(q)
      );
      if (list.title.toLowerCase().includes(q) || matchingTask) {
        hits.push({
          id: `chk-${list.id}`,
          section: 'checklist',
          sectionLabel: 'Checklist',
          title: list.title,
          snippet: matchingTask
            ? `Task: ${matchingTask.title}`
            : `${list.tasks.length} tasks`,
          targetId: list.id,
        });
      }
    }

    for (const item of vaultData.questions) {
      const inTitle = item.title.toLowerCase().includes(q);
      const inCat = (item.category || '').toLowerCase().includes(q);
      const inAns = item.answer.toLowerCase().includes(q);
      const inDesc = item.description.toLowerCase().includes(q);
      if (inTitle || inCat || inAns || inDesc) {
        hits.push({
          id: `q-${item.id}`,
          section: 'questions',
          sectionLabel: 'Questions',
          title: item.title,
          snippet: inAns
            ? item.answer
            : inDesc
              ? item.description
              : item.category
                ? item.category
                : item.answered
                  ? 'Answered'
                  : 'Unanswered',
          targetId: item.id,
        });
      }
    }

    for (const prompt of vaultData.prompts) {
      if (
        prompt.title.toLowerCase().includes(q) ||
        prompt.body.toLowerCase().includes(q)
      ) {
        hits.push({
          id: `pr-${prompt.id}`,
          section: 'prompts',
          sectionLabel: prompt.inFlow ? 'Prompts · Flow' : 'Prompts · Storage',
          title: prompt.title,
          snippet: prompt.body,
          targetId: prompt.id,
          promptSubPage: prompt.inFlow ? 'flow' : 'storage',
        });
      }
    }

    if (diaryDek) {
      for (const entry of decryptedDiaryCache) {
        const plainBody = richHtmlToPlainText(entry.content);
        const inTitle = entry.title.toLowerCase().includes(q);
        const inBody = plainBody.toLowerCase().includes(q);
        const inDate = entry.date.toLowerCase().includes(q);
        if (inTitle || inBody || inDate) {
          hits.push({
            id: `diary-file-${entry.id}`,
            section: 'diary',
            sectionLabel: 'Secret File Vault',
            title: entry.title || 'Untitled File',
            snippet: plainBody || formatDiaryDateLabel(entry.date).full,
            targetId: entry.id,
          });
        }
      }
    } else {
      for (const entry of vaultData.diaryEntries) {
        if (entry.date.toLowerCase().includes(q)) {
          hits.push({
            id: `diary-date-${entry.id}`,
            section: 'diary',
            sectionLabel: 'Secret File Vault',
            title: formatDiaryDateLabel(entry.date).full,
            snippet: 'Locked file date match',
            targetId: entry.date,
          });
        }
      }
    }

    for (const img of vaultData.images) {
      if (
        img.description.toLowerCase().includes(q) ||
        img.fileName.toLowerCase().includes(q)
      ) {
        hits.push({
          id: `img-${img.id}`,
          section: 'images',
          sectionLabel: 'Images',
          title: img.description || img.fileName,
          snippet: img.fileName,
          targetId: img.id,
        });
      }
    }

    for (const thought of vaultData.thoughts) {
      const displayTitle = getThoughtDisplayTitle(thought);
      const plainBody = richHtmlToPlainText(thought.content);
      if (
        displayTitle.toLowerCase().includes(q) ||
        plainBody.toLowerCase().includes(q)
      ) {
        hits.push({
          id: `th-${thought.id}`,
          section: 'thoughts',
          sectionLabel: 'Thoughts',
          title: displayTitle,
          snippet: plainBody,
          targetId: thought.id,
        });
      }
    }

    return hits.slice(0, 20);
  }, [searchQuery, vaultData, diaryDek, decryptedDiaryCache]);

  const handleSelectSearchHit = (hit: SearchHit) => {
    setSearchFocused(false);
    setActiveSection(hit.section);

    if (hit.section === 'checklist') {
      setFocusedChecklistId(hit.targetId);
    } else if (hit.section === 'questions') {
      setFocusedQuestionId(hit.targetId);
    } else if (hit.section === 'prompts' && hit.promptSubPage) {
      setFocusedPromptTarget({
        id: hit.targetId,
        subPage: hit.promptSubPage,
        nonce: Date.now(),
      });
    } else if (hit.section === 'diary') {
      if (hit.id.startsWith('diary-file-')) {
        setFocusedDiaryDate(null);
        setFocusedDiaryFileId(hit.targetId);
      } else {
        setFocusedDiaryFileId(null);
        setFocusedDiaryDate(hit.targetId);
      }
    } else if (hit.section === 'images') {
      setFocusedImageId(hit.targetId);
    } else if (hit.section === 'thoughts') {
      setFocusedThoughtId(hit.targetId);
    }
  };

  if (bootError && !authStatus) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[#F8FAFC] dark:bg-[#0B0D12] text-slate-900 dark:text-slate-100">
        <div className="max-w-md w-full rounded-xl bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <h1 className="text-lg font-semibold">Unable to reach My Vault</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {bootError}
          </p>
          <button
            type="button"
            onClick={() => void refreshAuthAndVault()}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!authStatus) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0B0D12] text-sm text-slate-500 dark:text-slate-400">
        Opening My Vault...
      </div>
    );
  }

  if (!authStatus.authenticated) {
    return (
      <VaultAuthGate
        authStatus={authStatus}
        theme={theme}
        onToggleTheme={toggleTheme}
        onAuthenticated={refreshAuthAndVault}
      />
    );
  }

  const sidebarContent = (isMobileDrawer: boolean) => {
    const collapsed = !isMobileDrawer && sidebarCollapsed;
    return (
      <div className="flex flex-col h-full justify-between py-4 px-3">
        <div className="space-y-6">
          <div
            className={`flex items-center ${
              collapsed ? 'justify-center' : 'justify-between px-2'
            }`}
          >
            {!collapsed && (
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 flex items-center justify-center shrink-0">
                  <Lock className="w-3.5 h-3.5" />
                </div>
                <span className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                  My Vault
                </span>
              </div>
            )}

            {isMobileDrawer ? (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSidebarCollapsed((c) => !c)}
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                {collapsed ? (
                  <PanelLeftOpen className="w-4 h-4" />
                ) : (
                  <PanelLeftClose className="w-4 h-4" />
                )}
              </button>
            )}
          </div>

          <nav aria-label="Primary sections" className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={collapsed ? item.label : undefined}
                  onClick={() => {
                    setActiveSection(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    collapsed ? 'justify-center' : ''
                  } ${
                    active
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!collapsed && (
                    <span className="truncate">{item.label}</span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-1 pt-4 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            title={collapsed ? 'Toggle theme' : undefined}
            onClick={toggleTheme}
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors ${
              collapsed ? 'justify-center' : ''
            }`}
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 shrink-0" />
            ) : (
              <Moon className="w-4 h-4 shrink-0" />
            )}
            {!collapsed && (
              <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
            )}
          </button>

          <button
            type="button"
            title={collapsed ? 'Settings' : undefined}
            onClick={() => {
              setSettingsOpen(true);
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors ${
              collapsed ? 'justify-center' : ''
            }`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Settings</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-[#0B0D12] text-slate-900 dark:text-slate-100">
      {/* Desktop Fixed Collapsible Left Sidebar */}
      <aside
        className={`hidden md:flex flex-col shrink-0 sticky top-0 h-screen bg-white dark:bg-[#131720] border-r border-slate-200 dark:border-slate-800 transition-all duration-200 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-60'
        }`}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden flex"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs" />
          <aside
            className="relative w-64 max-w-[80vw] h-full bg-white dark:bg-[#131720] border-r border-slate-200 dark:border-slate-800 shadow-xl z-10"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar with Mobile Menu Trigger & Global Search */}
        <header className="sticky top-0 z-30 bg-[#F8FAFC]/90 dark:bg-[#0B0D12]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80 px-4 sm:px-6 lg:px-8 py-3">
          <div className="max-w-5xl mx-auto flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="md:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] text-slate-600 dark:text-slate-300"
            >
              <Menu className="w-4 h-4" />
            </button>

            {/* Global Search */}
            <div ref={searchBoxRef} className="relative flex-1 max-w-xl">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onFocus={() => setSearchFocused(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchFocused(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setSearchFocused(false);
                    }
                  }}
                  placeholder="Search checklists, questions, prompts, secret files, images, thoughts..."
                  className="w-full pl-10 pr-9 py-2 rounded-lg text-sm bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {searchFocused && searchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 mt-2 rounded-xl bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 shadow-xl max-h-[70vh] overflow-y-auto z-40 divide-y divide-slate-100 dark:divide-slate-800/80">
                  {!diaryDek && vaultData.diaryEntries.length > 0 && (
                    <div className="px-4 py-2.5 bg-slate-50/80 dark:bg-[#0B0D12]/80 flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                      <span>
                        Secret File Vault is locked — unlock to search encrypted
                        files.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchFocused(false);
                          setActiveSection('diary');
                          setUnlockDiaryTrigger((n) => n + 1);
                        }}
                        className="font-medium text-slate-900 dark:text-slate-100 underline underline-offset-2 shrink-0"
                      >
                        Unlock File
                      </button>
                    </div>
                  )}

                  {searchResults.length === 0 ? (
                    <div className="px-4 py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                      No matching items found.
                    </div>
                  ) : (
                    searchResults.map((hit) => (
                      <button
                        key={hit.id}
                        type="button"
                        onClick={() => handleSelectSearchHit(hit)}
                        className="w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {hit.title}
                          </span>
                          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0">
                            {hit.sectionLabel}
                          </span>
                        </div>
                        {hit.snippet && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                            {hit.snippet}
                          </p>
                        )}
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Section Content */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          <div
            className={`${
              activeSection === 'prompts' ? 'max-w-7xl' : 'max-w-5xl'
            } mx-auto space-y-4`}
          >
            {saveError && (
              <div className="px-4 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
                <span>{saveError}</span>
                <button
                  type="button"
                  onClick={() => setSaveError(null)}
                  className="underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            {loadingData ? (
              <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
                Loading your vault...
              </div>
            ) : (
              <>
                {activeSection === 'checklist' && (
                  <ChecklistSection
                    checklists={vaultData.checklists}
                    onSaveChecklists={handleSaveChecklists}
                    focusedChecklistId={focusedChecklistId}
                  />
                )}

                {activeSection === 'questions' && (
                  <QuestionsSection
                    questions={vaultData.questions}
                    onSaveQuestions={handleSaveQuestions}
                    focusedQuestionId={focusedQuestionId}
                  />
                )}

                {activeSection === 'prompts' && (
                  <PromptsSection
                    prompts={vaultData.prompts}
                    onSavePrompts={handleSavePrompts}
                    focusTarget={focusedPromptTarget}
                  />
                )}

                {activeSection === 'diary' && (
                  <DiarySection
                    diaryEntries={vaultData.diaryEntries}
                    diaryKeyMeta={vaultData.diaryKeyMeta}
                    dek={diaryDek}
                    onUnlockSuccess={(unlockedDek, updatedMeta) => {
                      setDiaryDek(unlockedDek);
                      if (updatedMeta) {
                        setVaultData((prev) => ({
                          ...prev,
                          diaryKeyMeta: updatedMeta,
                        }));
                      }
                    }}
                    onLockDiary={handleLockDiary}
                    onSaveEntries={handleSaveDiaryEntries}
                    onSaveKeyMeta={handleSaveDiaryKeyMeta}
                    focusedDate={focusedDiaryDate}
                    focusedFileId={focusedDiaryFileId}
                    requestUnlockTrigger={unlockDiaryTrigger}
                  />
                )}

                {activeSection === 'images' && (
                  <ImagesSection
                    images={vaultData.images}
                    onSaveImages={handleSaveImages}
                    focusedImageId={focusedImageId}
                  />
                )}

                {activeSection === 'thoughts' && (
                  <ThoughtsSection
                    thoughts={vaultData.thoughts}
                    onSaveThoughts={handleSaveThoughts}
                    focusedThoughtId={focusedThoughtId}
                  />
                )}
              </>
            )}
          </div>
        </main>
      </div>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        theme={theme}
        onToggleTheme={toggleTheme}
        authStatus={authStatus}
        vaultData={vaultData}
        diaryUnlocked={Boolean(diaryDek)}
        onLockDiary={handleLockDiary}
        onUpdateDiaryKeyMeta={(meta, dek) => {
          setVaultData((prev) => ({ ...prev, diaryKeyMeta: meta }));
          setDiaryDek(dek);
        }}
        onLogout={handleLogout}
      />
    </div>
  );
}

export default function App() {
  return (
    <VaultErrorBoundary>
      <AppContent />
    </VaultErrorBoundary>
  );
}
