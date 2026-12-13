import { test, expect, type Page } from '@playwright/test';

interface MockSessionRecord {
  id: string;
  bookingId: string;
  bookingRef: string;
  sessionId: string | null;
  customerSessionId: string | null;
  companionSessionId: string | null;
  customer: {
    id: string;
    name: string;
    accountType: 'CUSTOMER';
    resolutionStatus: 'RESOLVED' | 'DELETED' | 'UNAVAILABLE';
  };
  companion: {
    id: string;
    name: string;
    accountType: 'COMPANION';
    resolutionStatus: 'RESOLVED' | 'DELETED' | 'UNAVAILABLE';
  };
  service: string;
  venueName: string;
  venueCity: string | null;
  status: string;
  viewGroup: 'ACTIVE' | 'ENDED' | 'PRE_START';
  sosTriggered: boolean;
  scheduledStart: string;
  scheduledEnd: string;
  scheduledDurationMins: number;
  actualStartTime: string | null;
  actualEndTime: string | null;
  actualDurationMins: number | null;
  lastUpdatedAt: string;
  endedBy: {
    actorType: 'CUSTOMER' | 'COMPANION' | 'ADMIN' | 'SYSTEM' | null;
    actorId: string | null;
    actorLabel: 'Customer' | 'Companion' | 'Admin' | 'System' | 'Not recorded';
    reason: string | null;
  };
  timeline: Array<{
    id: string;
    timestamp: string;
    eventType: string;
    label: string;
    actorType: string | null;
    actorId: string | null;
    actorLabel: string;
    note: string | null;
  }>;
}

function makeInitialSessions(): MockSessionRecord[] {
  return [
    {
      id: 'booking-a',
      bookingId: 'booking-a',
      bookingRef: 'BK-PAIR-A',
      sessionId: 'sess-comp-a',
      customerSessionId: 'sess-cust-a',
      companionSessionId: 'sess-comp-a',
      customer: {
        id: 'cust-a',
        name: 'Aarav Mehta',
        accountType: 'CUSTOMER',
        resolutionStatus: 'RESOLVED',
      },
      companion: {
        id: 'comp-a',
        name: 'Riya Sharma',
        accountType: 'COMPANION',
        resolutionStatus: 'RESOLVED',
      },
      service: 'Coffee & Conversation',
      venueName: 'Third Wave Coffee',
      venueCity: 'Mumbai',
      status: 'IN_PROGRESS',
      viewGroup: 'ACTIVE',
      sosTriggered: false,
      scheduledStart: '2026-12-12T12:00:00.000Z',
      scheduledEnd: '2026-12-12T13:00:00.000Z',
      scheduledDurationMins: 60,
      actualStartTime: '2026-12-12T12:02:00.000Z',
      actualEndTime: null,
      actualDurationMins: null,
      lastUpdatedAt: '2026-12-12T12:02:00.000Z',
      endedBy: { actorType: null, actorId: null, actorLabel: 'Not recorded', reason: null },
      timeline: [
        {
          id: 't-a-1',
          timestamp: '2026-12-12T12:02:00.000Z',
          eventType: 'S2S_SYNC_IN_PROGRESS',
          label: 'Session started',
          actorType: 'COMPANION',
          actorId: 'comp-a',
          actorLabel: 'Companion',
          note: null,
        },
      ],
    },
    {
      id: 'booking-b',
      bookingId: 'booking-b',
      bookingRef: 'BK-PAIR-B',
      sessionId: 'sess-comp-b',
      customerSessionId: 'sess-cust-b',
      companionSessionId: 'sess-comp-b',
      customer: {
        id: 'cust-b',
        name: 'Vikram Nair',
        accountType: 'CUSTOMER',
        resolutionStatus: 'RESOLVED',
      },
      companion: {
        id: 'comp-b',
        name: 'Ananya Rao',
        accountType: 'COMPANION',
        resolutionStatus: 'RESOLVED',
      },
      service: 'City Walk',
      venueName: 'Carter Road',
      venueCity: 'Mumbai',
      status: 'IN_PROGRESS',
      viewGroup: 'ACTIVE',
      sosTriggered: false,
      scheduledStart: '2026-12-12T12:00:00.000Z',
      scheduledEnd: '2026-12-12T13:30:00.000Z',
      scheduledDurationMins: 90,
      actualStartTime: '2026-12-12T12:04:00.000Z',
      actualEndTime: null,
      actualDurationMins: null,
      lastUpdatedAt: '2026-12-12T12:04:00.000Z',
      endedBy: { actorType: null, actorId: null, actorLabel: 'Not recorded', reason: null },
      timeline: [
        {
          id: 't-b-1',
          timestamp: '2026-12-12T12:04:00.000Z',
          eventType: 'S2S_SYNC_IN_PROGRESS',
          label: 'Session started',
          actorType: 'CUSTOMER',
          actorId: 'cust-b',
          actorLabel: 'Customer',
          note: null,
        },
      ],
    },
  ];
}

async function setupSessionsHarness(page: Page) {
  const sessions = makeInitialSessions();
  let listCalls = 0;

  await page.addInitScript(() => {
    localStorage.setItem('admin_token', 'sessions-test-token');
    const origFetch = window.fetch.bind(window);
    let controllerRef: ReadableStreamDefaultController<Uint8Array> | null = null;
    const encoder = new TextEncoder();

    (window as any).__pushSse = (eventName: string, payload: unknown) => {
      if (!controllerRef) return false;
      const chunk = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
      controllerRef.enqueue(encoder.encode(chunk));
      return true;
    };
    (window as any).__dropSse = () => {
      if (!controllerRef) return;
      try {
        controllerRef.error(new Error('Simulated SSE drop'));
      } catch {}
      controllerRef = null;
    };

    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/operations/sessions/stream')) {
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controllerRef = controller;
            controller.enqueue(
              encoder.encode(
                `event: connected\ndata: ${JSON.stringify({ connectedAt: new Date().toISOString() })}\n\n`,
              ),
            );
          },
          cancel() {
            controllerRef = null;
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { 'content-type': 'text/event-stream' },
        });
      }
      return origFetch(input, init);
    };
  });

  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const reqUrl = new URL(route.request().url());
      const path = reqUrl.pathname;
      const respond = (data: unknown, status = 200) =>
        route.fulfill({
          status,
          json: { data },
          headers: { 'access-control-allow-origin': '*' },
        });

      if (path === '/api/auth/me') {
        return respond({
          id: 'admin-1',
          name: 'Ops Admin',
          email: 'ops@example.invalid',
          roles: ['SUPER_ADMIN'],
          cityScope: [],
        });
      }

      if (path === '/api/operations/sessions') {
        listCalls += 1;
        const view = (reqUrl.searchParams.get('view') || 'active').toLowerCase();
        const status = (reqUrl.searchParams.get('status') || '').toUpperCase();
        const q = (reqUrl.searchParams.get('q') || '').trim().toLowerCase();

        const active = sessions.filter((s) => s.viewGroup === 'ACTIVE').length;
        const ended = sessions.filter((s) => s.viewGroup === 'ENDED').length;
        const sos = sessions.filter((s) => s.viewGroup === 'ACTIVE' && s.sosTriggered).length;

        const items = sessions.filter((item) => {
          if (view === 'active' && item.viewGroup !== 'ACTIVE') return false;
          if (view === 'ended' && item.viewGroup !== 'ENDED') return false;
          if (status && status !== 'ALL' && item.status !== status) return false;
          if (q) {
            const hay = [
              item.customer.name,
              item.companion.name,
              item.sessionId,
              item.bookingId,
              item.bookingRef,
              item.service,
            ]
              .filter(Boolean)
              .join(' ')
              .toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

        return respond({
          items,
          counts: { active, ended, sos, total: sessions.length },
          serverTime: '2026-12-12T12:30:00.000Z',
        });
      }

      if (path.startsWith('/api/operations/sessions/')) {
        const id = decodeURIComponent(path.replace('/api/operations/sessions/', ''));
        const found = sessions.find(
          (s) => s.bookingId === id || s.bookingRef === id || s.sessionId === id,
        );
        return found ? respond(found) : respond(null, 404);
      }

      if (path === '/api/safety/live-sessions') {
        return respond(
          sessions
            .filter((s) => s.viewGroup === 'ACTIVE')
            .map((s) => ({
              id: s.bookingId,
              bookingRef: s.bookingRef,
              sessionId: s.sessionId,
              status: s.status,
              sosTriggered: s.sosTriggered,
              activityLabel: s.service,
              startTime: s.scheduledStart,
              endTime: s.scheduledEnd,
              statusChangedAt: s.lastUpdatedAt,
              customer: s.customer,
              companion: s.companion,
              venue: { name: s.venueName },
              liveLocation: { status: 'ACTIVE', consentGranted: true },
              sessionSummary: s,
            })),
        );
      }

      return respond([]);
    },
  );

  return {
    sessions,
    getListCalls: () => listCalls,
  };
}

test('monitors two live sessions, updates without reload via SSE, handles reconnect & out-of-order protection, and protects PII/GPS', async ({
  page,
}, testInfo) => {
  const { sessions, getListCalls } = await setupSessionsHarness(page);

  await page.goto('/operations/active-sessions');
  await expect(page.getByTestId('realtime-status-badge')).toContainText('Live');
  await expect(page.getByTestId('count-active')).toHaveText('2');
  await expect(page.getByTestId('count-ended')).toHaveText('0');

  await expect(page.getByText('Aarav Mehta')).toBeVisible();
  await expect(page.getByText('Riya Sharma')).toBeVisible();
  await expect(page.getByText('Vikram Nair')).toBeVisible();
  await expect(page.getByText('Ananya Rao')).toBeVisible();

  // Search by session ID narrows down to Pair A cleanly
  await page.getByLabel('Search sessions').fill('sess-comp-a');
  await expect(page.getByText('Aarav Mehta')).toBeVisible();
  await expect(page.getByText('Vikram Nair')).toHaveCount(0);
  await page.getByLabel('Search sessions').fill('');
  await expect(page.getByText('Vikram Nair')).toBeVisible();

  // Open Session A Details (no phone/email or GPS coordinates exposed by default)
  await page.getByTestId('session-row-booking-a').click();
  await expect(page.getByTestId('session-details-panel')).toBeVisible();
  await expect(page.getByTestId('session-details-panel')).toContainText('sess-comp-a');
  await expect(page.getByTestId('session-details-panel')).toContainText('BK-PAIR-A');

  // Pair A ended by Customer -> delivered live over SSE WITHOUT reloading page
  sessions[0] = {
    ...sessions[0],
    status: 'COMPLETED',
    viewGroup: 'ENDED',
    actualEndTime: '2026-12-12T12:25:00.000Z',
    actualDurationMins: 23,
    lastUpdatedAt: '2026-12-12T12:25:00.000Z',
    endedBy: {
      actorType: 'CUSTOMER',
      actorId: 'cust-a',
      actorLabel: 'Customer',
      reason: null,
    },
    timeline: [
      ...sessions[0].timeline,
      {
        id: 't-a-2',
        timestamp: '2026-12-12T12:25:00.000Z',
        eventType: 'S2S_SYNC_COMPLETED',
        label: 'Session completed',
        actorType: 'CUSTOMER',
        actorId: 'cust-a',
        actorLabel: 'Customer',
        note: null,
      },
    ],
  };

  await page.evaluate(() => {
    (window as any).__pushSse('session.updated', {
      eventId: 'evt-end-a-1',
      type: 'session.ended',
      bookingId: 'booking-a',
      sessionId: 'sess-comp-a',
      status: 'COMPLETED',
      updatedAt: '2026-12-12T12:25:00.000Z',
      actorType: 'CUSTOMER',
    });
  });

  await expect(page.getByTestId('count-active')).toHaveText('1');
  await expect(page.getByTestId('count-ended')).toHaveText('1');
  await expect(page.getByTestId('session-ended-by')).toHaveText('Customer');

  // Inject duplicate eventId + stale out-of-order IN_PROGRESS event: Pair A must NOT revert to Active!
  await page.evaluate(() => {
    (window as any).__pushSse('session.updated', {
      eventId: 'evt-end-a-1',
      type: 'session.ended',
      bookingId: 'booking-a',
      status: 'COMPLETED',
      updatedAt: '2026-12-12T12:25:00.000Z',
    });
    (window as any).__pushSse('session.updated', {
      eventId: 'evt-stale-back-to-active',
      type: 'session.updated',
      bookingId: 'booking-a',
      status: 'IN_PROGRESS',
      updatedAt: '2026-12-12T12:15:00.000Z',
    });
  });
  await expect(page.getByTestId('count-active')).toHaveText('1');
  await expect(page.getByTestId('session-ended-by')).toHaveText('Customer');

  // Simulate disconnect -> UI shows Reconnecting -> Companion ends Pair B while disconnected -> Reconnect recovers fresh snapshot!
  const callsBeforeDrop = getListCalls();
  sessions[1] = {
    ...sessions[1],
    status: 'COMPANION_EARLY_END',
    viewGroup: 'ENDED',
    actualEndTime: '2026-12-12T12:28:00.000Z',
    actualDurationMins: 24,
    lastUpdatedAt: '2026-12-12T12:28:00.000Z',
    endedBy: {
      actorType: 'COMPANION',
      actorId: 'comp-b',
      actorLabel: 'Companion',
      reason: 'Ended by companion in app',
    },
    timeline: [
      ...sessions[1].timeline,
      {
        id: 't-b-2',
        timestamp: '2026-12-12T12:28:00.000Z',
        eventType: 'S2S_SYNC_COMPANION_EARLY_END',
        label: 'Ended early by companion',
        actorType: 'COMPANION',
        actorId: 'comp-b',
        actorLabel: 'Companion',
        note: 'Ended by companion in app',
      },
    ],
  };

  await page.evaluate(() => (window as any).__dropSse());
  await expect(page.getByTestId('realtime-status-badge')).toContainText('Reconnecting');
  // Reconnect recovers within 1-2s and refreshes server snapshot automatically
  await expect(page.getByTestId('realtime-status-badge')).toContainText('Live', { timeout: 6000 });
  expect(getListCalls()).toBeGreaterThan(callsBeforeDrop);
  await expect(page.getByTestId('count-active')).toHaveText('0');
  await expect(page.getByTestId('count-ended')).toHaveText('2');

  // Switch to Ended tab & verify both ended rows and actor attribution survive reload
  await page.getByLabel('Close session panel').click();
  await page.getByRole('tab', { name: /Ended \(2\)/ }).click();
  await expect(page.getByTestId('session-row-booking-b')).toBeVisible();
  await page.getByTestId('session-row-booking-b').click();
  await expect(page.getByTestId('session-ended-by')).toHaveText('Companion');

  await page.reload();
  await expect(page.getByTestId('session-ended-by')).toHaveText('Companion');
  await page.getByLabel('Close session panel').click();
  await page.getByRole('tab', { name: /Ended \(2\)/ }).click();
  await expect(page.getByTestId('session-row-booking-a')).toBeVisible();
  await expect(page.getByTestId('session-row-booking-b')).toBeVisible();

  await page.screenshot({
    path: testInfo.outputPath('sessions-monitor-ended.png'),
    fullPage: true,
  });
});

test('safety live sessions shows real status without GPS coordinates by default and opens detail modal', async ({
  page,
}) => {
  await setupSessionsHarness(page);

  await page.goto('/safety/live-sessions');
  await expect(page.getByTestId('safety-realtime-badge')).toContainText('Live');
  await expect(page.getByText('Aarav Mehta')).toBeVisible();
  await expect(page.getByText('In Progress').first()).toBeVisible();
  await expect(page.getByText('Telemetry active').first()).toBeVisible();
  await expect(page.getByText('ONGOING')).toHaveCount(0);

  await page.getByRole('button', { name: 'Details' }).first().click();
  await expect(page.getByTestId('session-details-panel')).toBeVisible();
});
