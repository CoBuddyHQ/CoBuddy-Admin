'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ADMIN_HOME_ITEM, MENU_GROUPS } from '@/lib/navigation/adminMenu';
import { hasPermission } from '@/lib/auth/permissions';
import { isRouteReleased } from '@/lib/release';
import { useAuthStore } from '@/store/authStore';
import { cn } from '@/lib/utils';

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        onOpenChange(!open);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  const items = useMemo(() => {
    if (!user) return [];
    const list = [{ ...ADMIN_HOME_ITEM, group: 'OVERVIEW' }];
    for (const group of MENU_GROUPS) {
      for (const item of group.items) {
        if (isRouteReleased(item.path) && hasPermission(user.roles, item.module)) {
          list.push({ ...item, group: group.title });
        }
      }
    }
    return list;
  }, [user]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        item.path.toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q),
    );
  }, [items, query]);

  const safeIndex = filtered.length > 0 ? Math.min(selectedIndex, filtered.length - 1) : 0;

  const handleSelect = (path: string) => {
    onOpenChange(false);
    setQuery('');
    setSelectedIndex(0);
    router.push(path);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) {
          setQuery('');
          setSelectedIndex(0);
        }
      }}
    >
      <DialogContent className="sm:max-w-xl p-0 gap-0 overflow-hidden" showCloseButton={false}>
        <DialogHeader className="sr-only">
          <DialogTitle>Quick navigation search</DialogTitle>
        </DialogHeader>
        <div className="flex items-center border-b px-3">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground mr-2" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIndex((idx) =>
                  filtered.length === 0 ? 0 : Math.min(filtered.length - 1, idx + 1),
                );
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIndex((idx) => Math.max(0, idx - 1));
              } else if (e.key === 'Enter' && filtered[safeIndex]) {
                e.preventDefault();
                handleSelect(filtered[safeIndex].path);
              }
            }}
            placeholder="Jump to Verification, Companions, Tickets, Payouts..."
            className="border-0 shadow-none focus-visible:ring-0 h-12"
            aria-label="Search admin pages"
          />
          <kbd className="hidden sm:inline-flex rounded border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2" role="listbox" aria-label="Admin routes">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              No matching pages found for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.path}
                type="button"
                role="option"
                aria-selected={idx === safeIndex}
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => handleSelect(item.path)}
                className={cn(
                  'w-full flex items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm transition-colors',
                  idx === safeIndex
                    ? 'bg-accent text-accent-foreground'
                    : 'text-foreground hover:bg-accent/60',
                )}
              >
                <item.icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <div className="font-medium truncate">{item.name}</div>
                  {item.description ? (
                    <div className="text-xs text-muted-foreground truncate">{item.description}</div>
                  ) : null}
                </div>
                <span className="hidden sm:inline text-[10px] font-semibold tracking-wider text-muted-foreground uppercase shrink-0">
                  {item.group}
                </span>
              </button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
