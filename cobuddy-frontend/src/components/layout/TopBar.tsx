'use client';

import { useState } from 'react';
import { Bell, Menu, Monitor, Moon, Search, Sun, User as UserIcon } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { useUiStore } from '@/store/uiStore';
import { useStaffNotifications } from '@/modules/system/staff-notifications/hooks/useStaffNotifications';
import { authApi } from '@/lib/api/client';
import { CommandPalette } from '@/components/layout/CommandPalette';
import Link from 'next/link';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuGroup,
} from '@/components/ui/dropdown-menu';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { useTheme } from 'next-themes';
import { useRouter } from 'next/navigation';

export function TopBar() {
  const router = useRouter();
  const { user, logout } = useAuthStore();
  const { setMobileSidebarOpen } = useUiStore();
  const { setTheme, theme } = useTheme();
  const { notifications } = useStaffNotifications();
  const [commandOpen, setCommandOpen] = useState(false);

  const handleLogout = async () => {
    const refreshToken = localStorage.getItem('admin_refresh_token');
    try {
      if (refreshToken) await authApi.logout(refreshToken);
    } catch {
      // Clear the local session even if the API cannot be reached.
    } finally {
      localStorage.removeItem('admin_token');
      localStorage.removeItem('admin_refresh_token');
      logout();
      router.replace('/login');
    }
  };

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 sm:gap-4 border-b border-border bg-card px-3 sm:px-6">
      <Button
        variant="ghost"
        size="icon"
        className="md:hidden shrink-0"
        onClick={() => setMobileSidebarOpen(true)}
        aria-label="Open navigation menu"
      >
        <Menu className="h-5 w-5" />
      </Button>

      <div className="flex flex-1 items-center gap-2 sm:gap-4 min-w-0">
        <Button
          variant="outline"
          className="w-full max-w-sm justify-between text-muted-foreground hidden md:flex"
          onClick={() => setCommandOpen(true)}
          aria-label="Open quick navigation search"
        >
          <span className="flex items-center truncate">
            <Search className="mr-2 h-4 w-4 shrink-0" />
            <span className="truncate">Search pages &amp; actions...</span>
          </span>
          <kbd className="rounded border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground shrink-0">
            Ctrl+K
          </kbd>
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden"
          onClick={() => setCommandOpen(true)}
          aria-label="Open quick navigation search"
        >
          <Search className="h-5 w-5" />
        </Button>
      </div>
      <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} />

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="Appearance theme"
            title={`Theme: ${theme ?? 'system'}`}
            className={`${buttonVariants({ variant: 'ghost', size: 'icon' })} relative outline-none cursor-pointer`}
          >
            <Sun className="h-5 w-5 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
            <Moon className="absolute h-5 w-5 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
            <span className="sr-only">Appearance theme</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40">
            <DropdownMenuLabel>Theme</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setTheme('light')} className="cursor-pointer">
              <Sun className="mr-2 h-4 w-4" />
              <span>Light</span>
              {theme === 'light' && <span className="ml-auto text-xs text-primary">Active</span>}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setTheme('dark')} className="cursor-pointer">
              <Moon className="mr-2 h-4 w-4" />
              <span>Dark</span>
              {theme === 'dark' && <span className="ml-auto text-xs text-primary">Active</span>}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setTheme('system')} className="cursor-pointer">
              <Monitor className="mr-2 h-4 w-4" />
              <span>System</span>
              {(theme === 'system' || !theme) && (
                <span className="ml-auto text-xs text-primary">Active</span>
              )}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="Notifications"
            className={`${buttonVariants({ variant: 'ghost', size: 'icon' })} relative outline-none cursor-pointer`}
          >
            <Bell className="h-5 w-5" />
            {notifications.length > 0 && (
              <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-destructive" />
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-80" align="end">
            <DropdownMenuLabel>Notifications</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {notifications.length === 0 ? (
              <div className="p-4 text-sm text-center text-muted-foreground">
                No new notifications
              </div>
            ) : (
              <DropdownMenuGroup>
                {notifications.map((notif) => (
                  <DropdownMenuItem key={notif.id} className="cursor-pointer p-0">
                    <Link href={notif.href} className="flex flex-col items-start gap-1 p-3 w-full">
                      <span className="text-sm font-medium">{notif.title}</span>
                      <span className="text-xs text-muted-foreground">{notif.description}</span>
                    </Link>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="Account menu"
            className="relative h-8 w-8 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            <Avatar className="h-8 w-8">
              <AvatarFallback className="bg-primary/15 text-primary font-semibold text-xs">
                {user?.name?.substring(0, 2).toUpperCase() || 'AD'}
              </AvatarFallback>
            </Avatar>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-56" align="end">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="font-normal">
                <div className="flex flex-col space-y-1">
                  <p className="text-sm font-medium leading-none">{user?.name}</p>
                  <p className="text-xs leading-none text-muted-foreground">{user?.email}</p>
                  {user?.roles && user.roles.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-2">
                      {user.roles.map((role) => (
                        <span
                          key={role}
                          className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-primary/10 text-primary"
                        >
                          {role.replace(/_/g, ' ')}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem className="p-0">
                <Link href="/profile" className="cursor-pointer flex w-full px-2 py-1.5">
                  <UserIcon className="mr-2 h-4 w-4" />
                  <span>My Profile</span>
                </Link>
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleLogout} className="cursor-pointer">
              Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
