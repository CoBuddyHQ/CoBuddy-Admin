import { expect, test, type Page } from '@playwright/test';

const cityId = 'e4b95963-41b6-445d-908d-f48f0e6ba47b';
const options = {
  appLanguages: [{ id: 'en', code: 'en', name: 'English', active: true }],
  placeTypes: [{ id: 'cafe', code: 'cafe', displayName: { en: 'Cafe' }, isAllowed: true }],
  ticketCategories: [],
  notificationCategories: [{ code: 'GENERAL', label: { en: 'General' }, active: true }],
};
const weights = {
  trustScoreWeight: 35,
  ratingWeight: 25,
  responseTimeWeight: 15,
  acceptRateWeight: 10,
  sessionCompletionWeight: 10,
  proximityBonusWeight: 5,
  newCompanionBoostPercent: 20,
};

async function configure(page: Page, overrides: Record<string, unknown> = {}) {
  await page.addInitScript(() => localStorage.setItem('admin_token', 'workflow-browser-fixture'));
  const requested: string[] = [];
  await page.route(
    (url) =>
      ['localhost', '127.0.0.1', 'api.example.invalid'].includes(url.hostname) &&
      url.pathname.startsWith('/api/'),
    async (route) => {
      const path = new URL(route.request().url()).pathname.replace('/api', '');
      requested.push(path);
      const data: Record<string, unknown> = {
        '/auth/me': {
          id: 'workflow-staff',
          name: 'Workflow staff',
          email: 'workflow@example.invalid',
          roles: ['SUPER_ADMIN'],
          cityScopeIds: [],
        },
        '/admin-options/workflow': options,
        '/admin-options/cities': [{ id: cityId, name: { en: 'Test City' }, state: 'Region' }],
        '/discovery/ranking-config': weights,
        '/discovery/ranking-config/settings': {
          enableDarkThemeDefault: false,
          homeScreenLayout: 'GRID',
          featuredSectionTitle: 'Featured',
          maxFeaturedCompanions: 10,
        },
        '/operations/city-launch/waitlist/config': {
          requireInviteCode: true,
          autoApproveWaitlist: false,
          maxDailyInvites: 100,
        },
        '/platform-config/policy-docs/settings': {
          contactEmail: '',
          supportPhone: '',
          termsUrl: '',
          privacyUrl: '',
        },
        '/platform-config/training/quiz': {
          totalQuestions: 0,
          passCriteriaPercentage: null,
          activeCompanionsPassed: 0,
        },
        '/marketing/notifications/config': {
          deliveryConfigured: false,
          schedulingEnabled: false,
          provider: 'Gateway',
        },
        ...overrides,
      };
      await route.fulfill({ json: { success: true, data: data[path] ?? [] } });
    },
  );
  return requested;
}

const screens = [
  ['/discovery/events', 'Special Events & Category Highlights', '/discovery/events'],
  ['/discovery/ranking-config', 'Discovery & Ranking Config', '/discovery/ranking-config'],
  ['/operations/city-launch', 'City Launch', '/operations/city-launch'],
  ['/operations/growth-abuse', 'Growth', '/operations/growth-abuse'],
  ['/operations/venues', 'Venue Management', '/operations/venues'],
  ['/platform-config/policy-docs', 'Policy & Legal Documents', '/platform-config/policy-docs'],
  ['/platform-config/training', 'Training & Content Management', '/platform-config/training'],
  ['/marketing/notifications', 'Push Notifications & Triggers', '/marketing/announcements'],
  ['/legal/data-privacy', 'Data Privacy & Deletion Requests', '/legal/data-privacy'],
  ['/legal/legal-requests', 'Law-Enforcement Request Tracker', '/legal/legal-requests'],
  ['/support/sla-dashboard', 'SLA Tracking Dashboard', '/support/sla-dashboard/alerts'],
  ['/support/tickets', 'Support Tickets', '/support/tickets'],
];
for (const [path, heading, endpoint] of screens) {
  test(`workflow ${path} loads its real adapter and renders an empty database`, async ({
    page,
  }) => {
    const requested = await configure(page);
    await page.goto(path);
    await expect(
      page.getByRole('heading', { name: new RegExp(heading.replace(/[&]/g, '&')) }).first(),
    ).toBeVisible();
    await expect.poll(() => requested.includes(endpoint)).toBe(true);
    expect(requested).not.toContain('/employees');
    await expect(page.getByText('Module unavailable')).toHaveCount(0);
  });
}

test('events keep the draft after rejected writes and save the selected city ID', async ({
  page,
}) => {
  await configure(page);
  let reject = true;
  let saved: Record<string, unknown> | undefined;
  await page.route('**/api/discovery/events', async (route) => {
    if (route.request().method() === 'GET')
      return route.fulfill({
        json: { data: saved ? [{ ...saved, id: 'event-fixture', isActive: true }] : [] },
      });
    if (reject)
      return route.fulfill({
        status: 400,
        json: { error: { message: 'Date range was rejected' } },
      });
    saved = route.request().postDataJSON();
    return route.fulfill({ status: 201, json: { data: saved } });
  });
  await page.goto('/discovery/events');
  await page.getByRole('button', { name: 'Create Event', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('City', { exact: true }).selectOption(cityId);
  await dialog.getByPlaceholder("e.g. Valentine's Week").fill('Database event');
  await dialog.getByPlaceholder('Short description for the banner...').fill('Real saved content');
  await dialog.locator('input[type=date]').nth(0).fill('2027-01-01');
  await dialog.locator('input[type=date]').nth(1).fill('2027-01-02');
  await dialog.getByRole('button', { name: 'Create Event', exact: true }).click();
  await expect(page.getByText('Date range was rejected')).toBeVisible();
  await expect(dialog.getByPlaceholder("e.g. Valentine's Week")).toHaveValue('Database event');
  reject = false;
  await dialog.getByRole('button', { name: 'Create Event', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Database event', { exact: true })).toBeVisible();
  expect(saved?.cityId).toBe(cityId);
});

test('workflow read errors show retry instead of an empty successful list', async ({ page }) => {
  await configure(page);
  let fail = true;
  await page.route('**/api/discovery/events', (route) =>
    route.fulfill(
      fail
        ? { status: 503, json: { error: { message: 'Temporary outage' } } }
        : { json: { data: [] } },
    ),
  );
  await page.goto('/discovery/events');
  await expect(page.getByRole('heading', { name: 'Unable to load this module' })).toBeVisible({
    timeout: 15000,
  });
  fail = false;
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Special Events & Category Highlights' }),
  ).toBeVisible();
});

test('notifications cannot send through an unconfigured provider', async ({ page }) => {
  await configure(page, {
    '/marketing/announcements': [
      {
        id: 'draft',
        title: 'Saved draft',
        message: 'Message',
        category: 'GENERAL',
        status: 'DRAFT',
        targetAudience: 'ALL',
      },
    ],
  });
  await page.goto('/marketing/notifications');
  await expect(page.getByText('Saved draft')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send push', exact: true })).toBeDisabled();
});

test('SLA does not invent a resolution time for unmeasured historical tickets', async ({
  page,
}) => {
  await configure(page, {
    '/support/sla-dashboard/performance': [
      {
        agentId: 'staff',
        agentName: 'Agent',
        ticketsResolved: 2,
        averageResolutionTimeMs: null,
        slaBreaches: 0,
        activeTickets: 0,
      },
    ],
  });
  await page.goto('/support/sla-dashboard');
  await expect(page.getByText('Not measured')).toBeVisible();
});
test('event toggles ignore repeat clicks and unlock after an error', async ({ page }) => {
  await configure(page);
  const makeEvent = (id: string, title: string) => ({
    id,
    title,
    description: 'Fixture event',
    startDate: '2027-01-01',
    endDate: '2027-01-03',
    isActive: true,
  });
  const events = [makeEvent('first', 'First event'), makeEvent('second', 'Second event')];
  const writes: string[] = [];
  let rejectFirst = () => {};
  const firstResponse = new Promise<void>((resolve) => {
    rejectFirst = resolve;
  });
  await page.route('**/api/discovery/events', (route) => route.fulfill({ json: { data: events } }));
  await page.route('**/api/discovery/events/*/active', async (route) => {
    const id = new URL(route.request().url()).pathname.split('/').at(-2)!;
    writes.push(id);
    if (id === 'first' && writes.filter((value) => value === id).length === 1) {
      await firstResponse;
      return route.fulfill({ status: 503, json: { error: { message: 'Temporary outage' } } });
    }
    const event = events.find((item) => item.id === id)!;
    event.isActive = route.request().postDataJSON().active;
    return route.fulfill({ json: { data: event } });
  });

  await page.goto('/discovery/events');
  const first = page.getByRole('button', { name: 'Deactivate Event', exact: true }).first();
  // Both events arrive before React can render the pending button state.
  await first.evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(page.getByRole('button', { name: 'Updating...', exact: true })).toBeDisabled();
  await expect.poll(() => writes).toEqual(['first']);
  rejectFirst();
  await expect(first).toBeEnabled();
  await first.click();
  await expect(page.getByRole('button', { name: 'Activate Event', exact: true })).toHaveCount(1);
  expect(writes).toEqual(['first', 'first']);

  await page.getByRole('button', { name: 'Deactivate Event', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Activate Event', exact: true })).toHaveCount(2);
  expect(writes).toEqual(['first', 'first', 'second']);
});

test('inbox limits requests by role and recovers an unavailable queue', async ({ page }) => {
  const requests = await configure(page, {
    '/auth/me': { id: 'staff', roles: ['MODERATOR'], name: 'Moderator', cityScopeIds: [] },
  });
  let failed = true;
  await page.route('**/api/moderation/reviews?**', (route) =>
    route.fulfill({ json: { data: [], meta: { totalItems: 12 } } }),
  );
  await page.route('**/api/verification/cases?**', (route) =>
    route.fulfill({ json: failed ? { data: [] } : { data: [], meta: { totalItems: 23 } } }),
  );
  await page.goto('/inbox');
  await expect(page.getByRole('heading', { name: 'Request inbox' })).toBeVisible();
  await expect(page.getByText('12', { exact: true })).toBeVisible();
  await expect(page.getByRole('main')).toBeVisible();
  const row = page.getByRole('group', { name: 'Identity verification' });
  await expect(row.getByRole('button', { name: 'Retry' })).toBeVisible();
  failed = false;
  await row.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText('23', { exact: true })).toBeVisible();
  expect(requests).not.toContain('/financial/payouts');
  expect(requests).not.toContain('/marketing/announcements');
  await expect(page.getByRole('link', { name: 'Open Pending payouts' })).toHaveCount(0);
  await page.getByRole('button', { name: 'App screens' }).click();
  await expect(page.getByText('94 matching screens')).toBeVisible();
  await page.getByLabel('Mobile app').selectOption('Companion');
  await expect(page.getByText('181 matching screens')).toBeVisible();
  await page.getByLabel('Find a screen').fill('GovernmentIDUpload');
  await expect(page.getByText('1 matching screens')).toBeVisible();
  await page.getByRole('link', { name: 'Open identity checks' }).click();
  const request = page.waitForRequest((r) => r.url().includes('applicantType=COMPANION'));
  await page.getByLabel('Applicant type').selectOption('COMPANION');
  await request;
});

test('city campaigns allow publication and unpublication separately from push', async ({
  page,
}) => {
  await configure(page);
  let published = false;
  await page.route('**/api/marketing/announcements', (route) =>
    route.fulfill({
      json: {
        data: [
          {
            id: 'c',
            title: 'City update',
            message: 'Test',
            category: 'GENERAL',
            targetAudience: 'CITY_SPECIFIC',
            targetCity: cityId,
            status: 'DRAFT',
            isPublished: published,
          },
        ],
      },
    }),
  );
  await page.route('**/api/marketing/announcements/c/*', (route) => {
    published = route.request().url().endsWith('/publish');
    return route.fulfill({ json: { data: { id: 'c', isPublished: published } } });
  });
  page.on('dialog', (dialog) => void dialog.accept());
  await page.goto('/marketing/notifications');
  await expect(page.getByText(/Customers in Test City/)).toBeVisible();
  await page.getByRole('button', { name: 'Publish in app' }).click();
  await page.getByRole('button', { name: 'Unpublish' }).click();
  await expect(page.getByRole('button', { name: 'Publish in app' })).toBeEnabled();
  expect(published).toBe(false);
  await page.getByLabel('Campaign visibility').selectOption('expired');
  await expect(page.getByText('No matching campaigns.')).toBeVisible();
});

test('review decisions require confirmation and removal reason', async ({ page }) => {
  await configure(page);
  let status = 'PENDING';
  let note = '';
  await page.route('**/api/moderation/reviews?**', (route) => {
    const matches = new URL(route.request().url()).searchParams.get('status') === status;
    return route.fulfill({
      json: {
        data: matches
          ? [
              {
                id: 'r',
                byCustomerId: 'c',
                toCompanionId: 'p',
                moderationStatus: status,
                rating: 3,
                text: 'Review text',
                createdAt: '2026-01-01',
              },
            ]
          : [],
        meta: { totalPages: 1 },
      },
    });
  });
  await page.route('**/api/moderation/reviews/r/*', (route) => {
    const removal = route.request().url().endsWith('remove');
    status = removal ? 'REMOVED' : 'APPROVED';
    if (removal) note = route.request().postDataJSON().reason;
    return route.fulfill({ json: { data: { id: 'r', moderationStatus: status } } });
  });
  await page.goto('/moderation/reviews');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Approve').click();
  expect(status).toBe('PENDING');
  await button('Confirm approval').click();
  await expect(page.getByText('No reviews in this view.')).toBeVisible();
  await button('Approved').click();
  await button('Remove').click();
  await expect(button('Confirm removal')).toBeDisabled();
  await page.getByLabel('Reason for removal').fill('Spam');
  await button('Confirm removal').click();
  await expect(page.getByText('No reviews in this view.')).toBeVisible();
  expect(note).toBe('Spam');
  await button('Removed').click();
  await expect(page.getByText('Review text')).toBeVisible();
  await expect(button('Approve')).toHaveCount(0);
});

test('appeals use the original ban and require a reason to lift', async ({ page }) => {
  await configure(page);
  let body: unknown;
  await page.route('**/api/moderation/appeals?**', (route) =>
    route.fulfill({
      json: {
        data: body
          ? []
          : [
              {
                id: 'app',
                banId: 'b',
                status: 'OPEN',
                createdAt: '2026-01-01',
                appealReason: 'My appeal',
                ban: { reason: 'Original restriction', userId: 'p', userType: 'COMPANION' },
              },
            ],
        meta: { totalPages: 1 },
      },
    }),
  );
  await page.route('**/api/moderation/appeals/app/status', (route) => {
    body = route.request().postDataJSON();
    return route.fulfill({
      json: { data: { id: 'app', status: 'APPROVED' }, meta: { downstreamSynced: false } },
    });
  });
  page.on('dialog', (dialog) => void dialog.accept());
  await page.goto('/moderation/appeals');
  await expect(page.getByText('Original restriction', { exact: true })).toBeVisible();
  const approve = page.getByRole('button', { name: 'Approve and lift ban' });
  await expect(approve).toBeDisabled();
  await page.getByLabel('Decision reason').fill('Correction');
  await approve.click();
  await expect(page.getByText('No matching appeals.')).toBeVisible();
  expect(body).toEqual({ status: 'APPROVED', reviewNote: 'Correction' });
});
test('reports keep notes on failure and show the ban status', async ({ page }) => {
  await configure(page, {
    '/moderation/reports/report': {
      id: 'report',
      status: 'OPEN',
      categoryCode: 'SAFETY',
      reporterId: 'customer',
      reportedUserId: 'companion',
      reportedUserBanStatus: 'BANNED',
      description: 'Reported problem',
      createdAt: '2026-01-01',
    },
  });
  await page.route('**/api/moderation/reports/report/status', (route) =>
    route.fulfill({ status: 409, json: { error: { message: 'Already handled' } } }),
  );
  await page.goto('/moderation/reports/report');
  await expect(page.getByText('Banned', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /escalate/i }).click();
  const note = page.getByPlaceholder('Add your investigation notes or reason...');
  await note.fill('Keep my notes');
  const response = page.waitForResponse((r) => r.url().endsWith('/report/status'));
  await page.getByRole('button', { name: 'Save & Update' }).click();
  await response;
  await expect(note).toHaveValue('Keep my notes');
});
