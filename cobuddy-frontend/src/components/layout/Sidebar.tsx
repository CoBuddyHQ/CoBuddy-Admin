'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { useUiStore } from '@/store/uiStore';
import { hasPermission } from '@/lib/auth/permissions';
import { cn } from '@/lib/utils';
import { isRouteReleased } from '@/lib/release';
import { ADMIN_HOME_ITEM, MENU_GROUPS } from '@/lib/navigation/adminMenu';
import { useStaffNotifications } from '@/modules/system/staff-notifications/hooks/useStaffNotifications';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export function Sidebar() {
  const pathname = usePathname();
  const { user } = useAuthStore();
  const { sidebarCollapsed, toggleSidebar } = useUiStore();
  const { counts } = useStaffNotifications();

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

  return (
    <div
      className={cn(
        'flex flex-col border-r bg-card transition-all duration-300 relative h-full flex-shrink-0 z-10',
        sidebarCollapsed ? 'w-16' : 'w-16 md:w-64',
      )}
    >
      <div className="flex h-14 items-center justify-between px-4 border-b">
        {!sidebarCollapsed && (
          <>
            <Link href="/" className="hidden md:flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400 font-bold text-xs border border-amber-500/30">
                KB
              </span>
              <span className="font-bold text-base">KoBuddy Admin</span>
            </Link>
            <Link
              href="/"
              className="md:hidden inline-flex h-8 w-8 items-center justify-center rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400 font-bold text-xs border border-amber-500/30 mx-auto"
              aria-label="KoBuddy Admin Home"
            >
              KB
            </Link>
          </>
        )}
        {sidebarCollapsed && (
          <Link
            href="/"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400 font-bold text-xs border border-amber-500/30 mx-auto"
            aria-label="KoBuddy Admin Home"
          >
            KB
          </Link>
        )}
      </div>

      <div className="flex-1 overflow-y-auto py-4 scrollbar-hide">
        <div className="mb-4 px-2">
          <Link
            href={ADMIN_HOME_ITEM.path}
            title={ADMIN_HOME_ITEM.name}
            aria-label={ADMIN_HOME_ITEM.name}
            className={cn(
              'flex items-center gap-3 rounded-md px-2 py-2 text-sm font-medium transition-colors',
              pathname === '/'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
              sidebarCollapsed ? 'justify-center' : 'justify-center md:justify-start',
            )}
          >
            <ADMIN_HOME_ITEM.icon className="h-4 w-4 shrink-0" />
            {!sidebarCollapsed && <span className="hidden md:inline">{ADMIN_HOME_ITEM.name}</span>}
          </Link>
        </div>

        {MENU_GROUPS.map((group) => {
          const visibleItems = group.items.filter(
            (item) => isRouteReleased(item.path) && hasPermission(user.roles, item.module),
          );

          if (visibleItems.length === 0) return null;

          return (
            <div key={group.title} className="mb-5 px-2">
              {!sidebarCollapsed && (
                <div className="hidden md:block mb-2 px-2 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                  {group.title}
                </div>
              )}
              <div className="space-y-1">
                {visibleItems.map((item) => {
                  const isActive = pathname.startsWith(item.path);
                  const badge = getBadge(item.module);
                  return (
                    <Link
                      key={item.path}
                      href={item.path}
                      title={item.name}
                      aria-label={item.name}
                      className={cn(
                        'relative flex items-center gap-3 rounded-md px-2 py-2 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                        sidebarCollapsed ? 'justify-center' : 'justify-center md:justify-start',
                      )}
                    >
                      <item.icon className="h-4 w-4 shrink-0" />
                      {!sidebarCollapsed && (
                        <span className="hidden md:inline flex-1 truncate">{item.name}</span>
                      )}
                      {badge && !sidebarCollapsed && (
                        <span
                          className={cn(
                            'hidden md:inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold',
                            badge.urgent
                              ? 'bg-destructive text-white'
                              : isActive
                                ? 'bg-primary-foreground/20 text-primary-foreground'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
                          )}
                        >
                          {badge.count > 99 ? '99+' : badge.count}
                        </span>
                      )}
                      {badge && (
                        <span
                          className={cn(
                            'md:hidden absolute top-1.5 right-1.5 h-2 w-2 rounded-full',
                            badge.urgent ? 'bg-destructive' : 'bg-amber-500',
                          )}
                        />
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <button
        onClick={toggleSidebar}
        aria-label={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'}
        title={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'}
        className="absolute -right-3 top-16 hidden md:flex h-6 w-6 items-center justify-center rounded-full border bg-background shadow-md hover:bg-accent"
      >
        {sidebarCollapsed ? (
          <ChevronRight className="h-4 w-4" />
        ) : (
          <ChevronLeft className="h-4 w-4" />
        )}
      </button>
    </div>
  );
}
