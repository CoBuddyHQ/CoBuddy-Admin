'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { useUiStore } from '@/store/uiStore';
import { hasPermission } from '@/lib/auth/permissions';
import { cn } from '@/lib/utils';
import { isRouteReleased } from '@/lib/release';
import { ADMIN_HOME_ITEM, MENU_GROUPS } from '@/lib/navigation/adminMenu';
import { useStaffNotifications } from '@/modules/system/staff-notifications/hooks/useStaffNotifications';
import { ChevronDown, ChevronLeft, ChevronRight, Search, X } from 'lucide-react';

export function Sidebar() {
  const pathname = usePathname();
  const { user } = useAuthStore();
  const {
    sidebarCollapsed,
    toggleSidebar,
    mobileSidebarOpen,
    setMobileSidebarOpen,
    expandedGroups,
    toggleGroup,
    ensureGroupExpanded,
    hydrateExpandedGroups,
  } = useUiStore();
  const { counts } = useStaffNotifications();
  const [filterQuery, setFilterQuery] = useState('');

  useEffect(() => {
    hydrateExpandedGroups();
  }, [hydrateExpandedGroups]);

  // Auto-expand the group containing the active route.
  useEffect(() => {
    for (const group of MENU_GROUPS) {
      if (group.items.some((item) => pathname.startsWith(item.path))) {
        ensureGroupExpanded(group.title);
      }
    }
  }, [pathname, ensureGroupExpanded]);

  // Close mobile drawer on route change or Escape.
  useEffect(() => {
    setMobileSidebarOpen(false);
  }, [pathname, setMobileSidebarOpen]);

  useEffect(() => {
    if (!mobileSidebarOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileSidebarOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileSidebarOpen, setMobileSidebarOpen]);

  const normalizedFilter = filterQuery.trim().toLowerCase();

  const visibleGroups = useMemo(() => {
    if (!user) return [];
    return MENU_GROUPS.map((group) => {
      const items = group.items.filter((item) => {
        if (!isRouteReleased(item.path) || !hasPermission(user.roles, item.module)) return false;
        if (!normalizedFilter) return true;
        return (
          item.name.toLowerCase().includes(normalizedFilter) ||
          group.title.toLowerCase().includes(normalizedFilter) ||
          (item.description ?? '').toLowerCase().includes(normalizedFilter)
        );
      });
      return { ...group, items };
    }).filter((g) => g.items.length > 0);
  }, [user, normalizedFilter]);

  if (!user) return null;

  const getBadge = (moduleKey: string): { count: number; urgent: boolean } | null => {
    if (moduleKey === 'sos-dashboard' && counts.sos > 0) {
      return { count: counts.sos, urgent: true };
    }
    if (moduleKey === 'verification' && counts.verification > 0) {
      return { count: counts.verification, urgent: false };
    }
    if (moduleKey === 'tickets' && counts.tickets > 0) {
      return { count: counts.tickets, urgent: false };
    }
    if (moduleKey === 'sla-dashboard' && counts.sla > 0) {
      return { count: counts.sla, urgent: true };
    }
    return null;
  };

  const renderNavContent = (isCompact: boolean) => (
    <>
      <div className="flex h-14 items-center justify-between px-4 border-b border-sidebar-border shrink-0">
        <Link
          href="/"
          className={cn(
            'flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md',
            isCompact && 'mx-auto',
          )}
          aria-label="CoBuddy Admin Home"
        >
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-primary/15 text-primary font-bold text-xs border border-primary/30 shrink-0">
            KB
          </span>
          {!isCompact && (
            <div className="min-w-0">
              <div className="font-bold text-sm leading-tight truncate text-sidebar-foreground">
                KoBuddy Admin
              </div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground leading-tight">
                Operations Suite
              </div>
            </div>
          )}
        </Link>
        <button
          type="button"
          onClick={() => setMobileSidebarOpen(false)}
          aria-label="Close navigation menu"
          className="md:hidden inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {!isCompact && (
        <div className="px-3 pt-3 pb-2 shrink-0">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Filter menu..."
              aria-label="Filter navigation menu"
              className="w-full h-8 rounded-md border border-sidebar-border bg-background/80 pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            {filterQuery && (
              <button
                type="button"
                onClick={() => setFilterQuery('')}
                aria-label="Clear menu filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      )}

      <nav
        aria-label="Main navigation"
        className="flex-1 overflow-y-auto px-2 py-2 space-y-2 scrollbar-hide"
      >
        <Link
          href={ADMIN_HOME_ITEM.path}
          title={ADMIN_HOME_ITEM.name}
          aria-label={ADMIN_HOME_ITEM.name}
          aria-current={pathname === '/' ? 'page' : undefined}
          className={cn(
            'relative flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            pathname === '/'
              ? 'bg-sidebar-primary text-sidebar-primary-foreground shadow-sm'
              : 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
            isCompact && 'justify-center px-2',
          )}
        >
          <ADMIN_HOME_ITEM.icon className="h-4 w-4 shrink-0" />
          {!isCompact && <span className="truncate">{ADMIN_HOME_ITEM.name}</span>}
        </Link>

        {visibleGroups.length === 0 && !isCompact && (
          <p className="px-3 py-4 text-xs text-muted-foreground text-center">
            No menu items match &ldquo;{filterQuery}&rdquo;.
          </p>
        )}

        {visibleGroups.map((group) => {
          const groupId = `nav-group-${group.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
          const isExpanded =
            isCompact || Boolean(normalizedFilter) || expandedGroups.includes(group.title);
          const groupAlertCount = group.items.reduce(
            (sum, item) => sum + (getBadge(item.module)?.count ?? 0),
            0,
          );
          const hasUrgent = group.items.some((item) => getBadge(item.module)?.urgent);

          return (
            <div key={group.title} className="pt-1">
              {!isCompact && (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.title)}
                  aria-expanded={isExpanded}
                  aria-controls={groupId}
                  className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-[10px] font-semibold text-muted-foreground uppercase tracking-wider hover:bg-sidebar-accent/60 hover:text-sidebar-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="truncate">{group.title}</span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {!isExpanded && groupAlertCount > 0 && (
                      <span
                        className={cn(
                          'inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full text-[10px] font-bold',
                          hasUrgent ? 'bg-destructive text-white' : 'bg-primary/20 text-primary',
                        )}
                      >
                        {groupAlertCount > 99 ? '99+' : groupAlertCount}
                      </span>
                    )}
                    <ChevronDown
                      className={cn(
                        'h-3.5 w-3.5 transition-transform duration-150',
                        !isExpanded && '-rotate-90',
                      )}
                    />
                  </span>
                </button>
              )}

              {isExpanded && (
                <div id={groupId} className={cn('space-y-0.5', !isCompact && 'mt-0.5')}>
                  {group.items.map((item) => {
                    const isActive =
                      item.path === '/' ? pathname === '/' : pathname.startsWith(item.path);
                    const badge = getBadge(item.module);
                    return (
                      <Link
                        key={item.path}
                        href={item.path}
                        title={item.name}
                        aria-label={item.name}
                        aria-current={isActive ? 'page' : undefined}
                        className={cn(
                          'relative flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          isActive
                            ? 'bg-sidebar-accent text-sidebar-accent-foreground before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-[3px] before:rounded-full before:bg-primary'
                            : 'text-muted-foreground hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground',
                          isCompact && 'justify-center px-2 py-2',
                        )}
                      >
                        <item.icon className={cn('h-4 w-4 shrink-0', isActive && 'text-primary')} />
                        {!isCompact && <span className="flex-1 truncate">{item.name}</span>}
                        {badge && !isCompact && (
                          <span
                            className={cn(
                              'inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold',
                              badge.urgent
                                ? 'bg-destructive text-white'
                                : 'bg-primary/15 text-primary',
                            )}
                          >
                            {badge.count > 99 ? '99+' : badge.count}
                          </span>
                        )}
                        {badge && isCompact && (
                          <span
                            className={cn(
                              'absolute top-1 right-1 h-2 w-2 rounded-full',
                              badge.urgent ? 'bg-destructive' : 'bg-primary',
                            )}
                          />
                        )}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>
    </>
  );

  return (
    <>
      {/* Desktop persistent collapsible sidebar */}
      <aside
        className={cn(
          'hidden md:flex flex-col border-r border-sidebar-border bg-sidebar transition-all duration-200 relative h-full shrink-0 z-10',
          sidebarCollapsed ? 'w-16' : 'w-64',
        )}
      >
        {renderNavContent(sidebarCollapsed)}
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'}
          title={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'}
          className="absolute -right-3 top-16 flex h-6 w-6 items-center justify-center rounded-full border border-sidebar-border bg-background text-foreground shadow-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {sidebarCollapsed ? (
            <ChevronRight className="h-3.5 w-3.5" />
          ) : (
            <ChevronLeft className="h-3.5 w-3.5" />
          )}
        </button>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-40 md:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <button
            type="button"
            aria-label="Close navigation backdrop"
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <aside className="relative z-50 flex w-72 max-w-[85vw] flex-col border-r border-sidebar-border bg-sidebar shadow-xl h-full">
            {renderNavContent(false)}
          </aside>
        </div>
      )}
    </>
  );
}
