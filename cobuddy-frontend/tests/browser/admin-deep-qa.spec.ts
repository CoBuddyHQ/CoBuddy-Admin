import { expect, test, type Page } from '@playwright/test';

const mockUser = {
  id: 'qa-super-admin',
  name: 'Avinash Shukla',
  email: 'qa-admin@example.invalid',
  roles: ['SUPER_ADMIN'],
  cityScopeIds: [],
};

async function installBaseRoutes(
  page: Page,
  options: {
    failCompanions?: boolean;
    failCustomers?: boolean;
    failSyncStatus?: boolean;
    failCompanionDetailSubqueries?: boolean;
    suspendSyncStatus?: 'SYNCED' | 'FAILED' | 'BLOCKED';
  } = {},
) {
  await page.addInitScript(() => {
    localStorage.setItem('admin_token', 'deep-qa-token');
    localStorage.setItem('admin_refresh_token', 'deep-qa-refresh');
  });

  const companionCalls: URL[] = [];
  const customerCalls: URL[] = [];

  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace(/^.*\/api/, '');

    if (path === '/auth/me') {
      return route.fulfill({ json: { data: mockUser } });
    }
    if (path === '/system/sync-status') {
      if (options.failSyncStatus) {
        return route.fulfill({ status: 503, json: { error: { message: 'Health probe failed' } } });
      }
      return route.fulfill({
        json: {
          data: {
            checkedAt: new Date().toISOString(),
            internalSecretConfigured: true,
            services: {
              customerBackend: {
                configured: true,
                reachable: true,
                httpStatus: 200,
                latencyMs: 42,
                error: null,
              },
              companionBackend: {
                configured: true,
                reachable: true,
                httpStatus: 200,
                latencyMs: 58,
                error: null,
              },
            },
            outbox: { pending: 1, failed: 1, blocked: 0, synced: 12 },
            queues: { pendingKycCases: 3, pendingProfileChanges: 2 },
            areas: [
              {
                area: 'KYC & Companion Approval',
                adminControls: 'Approve / Reject / Request Resubmission',
                status: 'LIVE',
                note: '3 pending KYC case(s); direct overrides disabled.',
                latencyMs: 42,
              },
              {
                area: 'Bans, Suspensions & Outbox',
                adminControls: 'Suspend / Restore / Approve Appeal',
                status: 'DEGRADED',
                note: 'Outbox: 1 pending, 1 failed, 0 blocked, 12 synced.',
                latencyMs: 58,
              },
              {
                area: 'Payouts & Refunds Settlement',
                adminControls: 'Review / Hold / Approve (markPaid & process = 503)',
                status: 'BLOCKED',
                note: 'Provider settlement webhook not connected.',
                latencyMs: null,
              },
            ],
          },
        },
      });
    }
    if (path === '/companions') {
      companionCalls.push(url);
      if (options.failCompanions) {
        return route.fulfill({ status: 503, json: { error: { message: 'Backend down' } } });
      }
      const now = Date.now();
      return route.fulfill({
        json: {
          data: [
            {
              id: 'comp-avail-1',
              name: 'Ananya Verma',
              email: 'ananya@example.invalid',
              phone: '+919999000001',
              city: { id: 'city-1', name: { en: 'Pune' } },
              joinDate: '2026-10-01T00:00:00.000Z',
              verificationStatus: 'VERIFIED',
              trustScore: 92,
              totalEarnings: 14500,
              totalSessions: 18,
              status: 'ACTIVE',
              isOnline: true,
              isAvailable: true,
              presenceUpdatedAt: new Date(now - 2 * 60_000).toISOString(),
              effectivePresence: 'AVAILABLE',
              isPresenceStale: false,
              lastSeenAt: new Date(now - 2 * 60_000).toISOString(),
            },
            {
              id: 'comp-stale-2',
              name: 'Rohan Mehta',
              email: 'rohan@example.invalid',
              phone: '+919999000002',
              city: { id: 'city-1', name: { en: 'Mumbai' } },
              joinDate: '2026-11-01T00:00:00.000Z',
              verificationStatus: 'PENDING',
              trustScore: 68,
              totalEarnings: 2200,
              totalSessions: 3,
              status: 'ACTIVE',
              isOnline: true,
              isAvailable: true,
              presenceUpdatedAt: new Date(now - 45 * 60_000).toISOString(),
              effectivePresence: 'STALE',
              isPresenceStale: true,
              lastSeenAt: new Date(now - 45 * 60_000).toISOString(),
            },
          ],
          meta: {
            page: Number(url.searchParams.get('page') || 1),
            pageSize: 20,
            totalItems: 22,
            totalPages: 2,
            hasNext: Number(url.searchParams.get('page') || 1) === 1,
            hasPrevious: Number(url.searchParams.get('page') || 1) > 1,
          },
        },
      });
    }
    if (path === '/companions/comp-avail-1') {
      return route.fulfill({
        json: {
          data: {
            id: 'comp-avail-1',
            name: 'Ananya Verma',
            email: 'ananya@example.invalid',
            phone: '+919999000001',
            city: { id: 'city-1', name: { en: 'Pune' } },
            verificationStatus: 'VERIFIED',
            trustScore: 92,
            totalEarnings: 14500,
            totalSessions: 18,
            status: 'ACTIVE',
            isOnline: true,
            isAvailable: true,
            presenceReason: 'heartbeat',
            presenceUpdatedAt: new Date().toISOString(),
            effectivePresence: 'AVAILABLE',
            isPresenceStale: false,
            lastSeenAt: new Date().toISOString(),
          },
        },
      });
    }
    if (path.match(/^\/companions\/[^/]+\/status$/)) {
      const status = options.suspendSyncStatus ?? 'FAILED';
      return route.fulfill({
        json: {
          success: true,
          data: { id: 'comp-avail-1', status: 'SUSPENDED' },
          meta: {
            syncStatus: status,
            syncError: status === 'FAILED' ? 'companion-backend returned HTTP 503' : null,
            outboxId: 'outbox-qa-1',
          },
          message:
            status === 'SYNCED'
              ? 'Companion status updated and synced.'
              : 'Companion status saved locally, but mobile sync is FAILED (HTTP 503). Queued for retry.',
        },
      });
    }
    if (path.startsWith('/companions/comp-avail-1/')) {
      if (options.failCompanionDetailSubqueries) {
        return route.fulfill({ status: 500, json: { error: { message: 'Subquery failed' } } });
      }
      if (path.endsWith('/earnings-breakdown')) {
        return route.fulfill({
          json: {
            data: {
              baseEarnings: 12000,
              bonusEarnings: 2500,
              platformFeeDeducted: 1800,
              totalNet: 12700,
            },
          },
        });
      }
      return route.fulfill({ json: { data: [] } });
    }
    if (path === '/customers') {
      customerCalls.push(url);
      if (options.failCustomers) {
        return route.fulfill({ status: 503, json: { error: { message: 'Customer API failed' } } });
      }
      return route.fulfill({
        json: {
          data: [
            {
              id: 'cust-1',
              name: 'Priya Singh',
              email: 'priya@example.invalid',
              phone: '+919888000001',
              joinDate: '2026-09-12T00:00:00.000Z',
              verificationStatus: 'VERIFIED',
              totalBookings: 4,
              walletBalance: 500,
              flagsCount: 0,
              status: 'ACTIVE',
            },
          ],
          meta: {
            page: 1,
            pageSize: 20,
            totalItems: 1,
            totalPages: 1,
            hasNext: false,
            hasPrevious: false,
          },
        },
      });
    }
    return route.fulfill({ json: { data: [] } });
  });

  return { companionCalls, customerCalls };
}

test('Control Center renders measured sync health, collapsible sidebar, and theme modes across desktop/tablet/mobile', async ({
  page,
}, testInfo) => {
  await installBaseRoutes(page);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByText('Measured Mobile-to-Admin Sync Health')).toBeVisible();
  await expect(page.getByText('Live Verified')).toBeVisible();
  await expect(page.getByText('Degraded')).toBeVisible();
  await expect(page.getByText('Blocked / Guarded')).toBeVisible();
  await expect(page.getByText('Outbox Failures')).toBeVisible();

  // Filter menu
  await page.getByLabel('Filter navigation menu').fill('Companion Dir');
  await expect(
    page
      .getByRole('navigation', { name: 'Main navigation' })
      .getByRole('link', { name: 'Companion Directory', exact: true }),
  ).toBeVisible();
  await page.getByLabel('Clear menu filter').click();

  await page.screenshot({ path: testInfo.outputPath('dashboard-1440-light.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // Switch to Dark theme via 3-mode menu
  await page.getByRole('button', { name: 'Appearance theme' }).click();
  await page.getByRole('menuitem', { name: /Dark/i }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.screenshot({ path: testInfo.outputPath('dashboard-1440-dark.png'), fullPage: true });

  // Tablet 1024
  await page.setViewportSize({ width: 1024, height: 768 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // Mobile 390 drawer
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Open navigation menu' }).click();
  await expect(page.getByRole('dialog', { name: 'Navigation menu' })).toBeVisible();
  await page.getByRole('button', { name: 'Close navigation menu' }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('dashboard-390-dark.png'), fullPage: true });
});

test('Companion Directory supports server-side presence filtering, honest outbox failure toast, and error retry', async ({
  page,
}, testInfo) => {
  const { companionCalls } = await installBaseRoutes(page, { suspendSyncStatus: 'FAILED' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/companions');

  await expect(page.getByText('Ananya Verma')).toBeVisible();
  await expect(page.getByRole('table').getByText('Online · Book Now + Scheduled')).toBeVisible();
  await expect(page.getByRole('table').getByText('Stale (>30m)')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('companions-1440-light.png'), fullPage: true });

  await page.getByLabel('Live presence filter').selectOption('STALE');
  await expect
    .poll(() => companionCalls.some((u) => u.searchParams.get('presence') === 'STALE'))
    .toBe(true);

  await page.getByLabel('Search companions').fill('Ananya');
  await expect
    .poll(() => companionCalls.some((u) => u.searchParams.get('search') === 'Ananya'))
    .toBe(true);

  // Suspend surfaces honest FAILED sync toast instead of fake success
  await page.getByRole('button', { name: 'Suspend' }).first().click();
  await page.getByRole('button', { name: 'Confirm Suspend' }).click();
  await expect(page.getByText(/mobile sync is FAILED/i)).toBeVisible();
});

test('Companion and Customer directories show error + Retry on HTTP 503 instead of empty list', async ({
  page,
}) => {
  await installBaseRoutes(page, { failCompanions: true, failCustomers: true });
  await page.goto('/companions');
  await expect(
    page.getByRole('alert').filter({ hasText: 'Unable to load companions' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
  await expect(page.getByText('No companions match')).toHaveCount(0);

  await page.goto('/customers');
  await expect(
    page.getByRole('alert').filter({ hasText: 'Could not load customers.' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
});

test('Companion Detail shows presence fields and independent tab retry on subquery failures', async ({
  page,
}) => {
  await installBaseRoutes(page, { failCompanionDetailSubqueries: true });
  await page.goto('/companions/comp-avail-1');
  await expect(page.getByText('AVAILABLE', { exact: true })).toBeVisible();
  await expect(page.getByText(/Reason: heartbeat/)).toBeVisible();
  await page.getByRole('tab', { name: 'Trust Score History' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Failed to load trust score history.' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
});
