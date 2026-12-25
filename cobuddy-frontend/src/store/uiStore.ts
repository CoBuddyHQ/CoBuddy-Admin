import { create } from 'zustand';

const EXPANDED_GROUPS_KEY = 'admin_sidebar_expanded_groups';
const DEFAULT_OPEN_GROUPS = [
  'WORKSPACE',
  'VERIFICATION & TRUST',
  'BOOKINGS & USERS',
  'SAFETY OPERATIONS',
];

function readExpandedGroups(): string[] {
  if (typeof window === 'undefined') return DEFAULT_OPEN_GROUPS;
  try {
    const raw = window.localStorage.getItem(EXPANDED_GROUPS_KEY);
    if (!raw) return DEFAULT_OPEN_GROUPS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === 'string')
      : DEFAULT_OPEN_GROUPS;
  } catch {
    return DEFAULT_OPEN_GROUPS;
  }
}

function writeExpandedGroups(groups: string[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(EXPANDED_GROUPS_KEY, JSON.stringify(groups));
  } catch {
    // Ignore storage quota / privacy mode failures.
  }
}

interface UiState {
  sidebarCollapsed: boolean;
  mobileSidebarOpen: boolean;
  expandedGroups: string[];
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setMobileSidebarOpen: (open: boolean) => void;
  toggleGroup: (title: string) => void;
  ensureGroupExpanded: (title: string) => void;
  hydrateExpandedGroups: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  sidebarCollapsed: false,
  mobileSidebarOpen: false,
  expandedGroups: DEFAULT_OPEN_GROUPS,
  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
  setMobileSidebarOpen: (open) => set({ mobileSidebarOpen: open }),
  toggleGroup: (title) =>
    set((state) => {
      const next = state.expandedGroups.includes(title)
        ? state.expandedGroups.filter((g) => g !== title)
        : [...state.expandedGroups, title];
      writeExpandedGroups(next);
      return { expandedGroups: next };
    }),
  ensureGroupExpanded: (title) =>
    set((state) => {
      if (state.expandedGroups.includes(title)) return state;
      const next = [...state.expandedGroups, title];
      writeExpandedGroups(next);
      return { expandedGroups: next };
    }),
  hydrateExpandedGroups: () => set({ expandedGroups: readExpandedGroups() }),
}));
