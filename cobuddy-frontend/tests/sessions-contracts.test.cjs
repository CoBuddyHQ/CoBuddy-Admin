const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function loadTs(relativePath, imports = {}) {
  const exports = {};
  const source = fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;
  vm.runInNewContext(compiled, {
    exports,
    process,
    require: (name) => {
      if (!(name in imports)) throw new Error('Unexpected import: ' + name);
      return imports[name];
    },
  });
  return exports;
}

test('SSE parser decodes multi-line frames cleanly and handles chunks split across reads', () => {
  const { parseSseChunk, parseSessionStreamEvent } = loadTs(
    'src/modules/operations/active-sessions/session-realtime.ts',
  );

  const part1 =
    'event: connected\ndata: {"connectedAt":"2026-12-12T12:00:00Z"}\n\nevent: session.updated\ndata: {"eventId":"e-1",';
  const r1 = parseSseChunk(part1);
  assert.equal(r1.frames.length, 1);
  assert.equal(r1.frames[0].event, 'connected');

  const part2 =
    r1.remainder +
    '"type":"session.ended","bookingId":"b-1","status":"COMPLETED","updatedAt":"2026-12-12T12:30:00Z"}\n\n';
  const r2 = parseSseChunk(part2);
  assert.equal(r2.frames.length, 1);
  const evt = parseSessionStreamEvent(r2.frames[0]);
  assert.equal(evt.eventId, 'e-1');
  assert.equal(evt.bookingId, 'b-1');
  assert.equal(evt.status, 'COMPLETED');
});

test('SessionStreamDeduplicator deduplicates repeated eventIds and prevents ended sessions from reverting to active', () => {
  const { SessionStreamDeduplicator, shouldTriggerReconnectRefresh } = loadTs(
    'src/modules/operations/active-sessions/session-realtime.ts',
  );

  const dedup = new SessionStreamDeduplicator();
  assert.equal(
    dedup.acceptEvent({
      eventId: 'evt-1',
      type: 'session.ended',
      bookingId: 'b-1',
      status: 'COMPLETED',
      updatedAt: '2026-12-12T12:30:00.000Z',
    }),
    true,
  );

  // Duplicate eventId rejected
  assert.equal(
    dedup.acceptEvent({
      eventId: 'evt-1',
      type: 'session.ended',
      bookingId: 'b-1',
      status: 'COMPLETED',
      updatedAt: '2026-12-12T12:30:00.000Z',
    }),
    false,
  );

  // Out-of-order delayed IN_PROGRESS rejected (both older AND later timestamps once ended)
  assert.equal(
    dedup.acceptEvent({
      eventId: 'evt-2',
      type: 'session.updated',
      bookingId: 'b-1',
      status: 'IN_PROGRESS',
      updatedAt: '2026-12-12T12:20:00.000Z',
    }),
    false,
  );
  assert.equal(
    dedup.acceptEvent({
      eventId: 'evt-3',
      type: 'session.updated',
      bookingId: 'b-1',
      status: 'IN_PROGRESS',
      updatedAt: '2026-12-12T12:35:00.000Z',
    }),
    false,
  );

  assert.equal(shouldTriggerReconnectRefresh('reconnecting', 'live'), true);
  assert.equal(shouldTriggerReconnectRefresh('connecting', 'live'), false);

  // Clock-skewed terminal transition from active -> ended must still be accepted, then lock ended state
  dedup.observeSessions([
    {
      bookingId: 'b-skew',
      status: 'IN_PROGRESS',
      viewGroup: 'ACTIVE',
      lastUpdatedAt: '2026-12-12T13:00:00.000Z',
    },
  ]);
  assert.equal(
    dedup.acceptEvent({
      eventId: 'evt-skew-end',
      type: 'session.ended',
      bookingId: 'b-skew',
      status: 'COMPLETED',
      updatedAt: '2026-12-12T12:40:00.000Z',
    }),
    true,
  );
  assert.equal(
    dedup.acceptEvent({
      eventId: 'evt-skew-revert',
      type: 'session.updated',
      bookingId: 'b-skew',
      status: 'IN_PROGRESS',
      updatedAt: '2026-12-12T13:05:00.000Z',
    }),
    false,
  );
});

test('sessions API client hits /operations/sessions endpoints and preserves Not recorded without guessing', async () => {
  const calls = [];
  const { getSessions, getSessionDetails, endSession } = loadTs(
    'src/modules/operations/active-sessions/api.ts',
    {
      '@/lib/api/client': {
        defaults: { baseURL: 'http://127.0.0.1:4400/api' },
        get: async (url, config) => {
          calls.push({ method: 'GET', url, config });
          if (url === '/operations/sessions') {
            return {
              data: {
                data: {
                  items: [],
                  counts: { active: 0, ended: 1, sos: 0, total: 1 },
                  serverTime: '2026-12-12T12:35:00.000Z',
                },
              },
            };
          }
          return {
            data: {
              data: {
                id: 'b-1',
                bookingId: 'b-1',
                bookingRef: 'BK-1',
                sessionId: 'sess-1',
                endedBy: {
                  actorType: null,
                  actorId: null,
                  actorLabel: 'Not recorded',
                  reason: null,
                },
              },
            },
          };
        },
        post: async (url, body) => {
          calls.push({ method: 'POST', url, body });
          return { data: { data: { id: 'b-1', status: 'COMPLETED' } } };
        },
      },
    },
  );

  const list = await getSessions({ view: 'ended', status: 'COMPLETED', q: 'sess-1' });
  assert.equal(list.counts.ended, 1);
  assert.equal(calls[0].url, '/operations/sessions');
  assert.equal(calls[0].config.params.view, 'ended');
  assert.equal(calls[0].config.params.status, 'COMPLETED');
  assert.equal(calls[0].config.params.q, 'sess-1');

  const detail = await getSessionDetails('b/1');
  assert.equal(calls[1].url, '/operations/sessions/b%2F1');
  assert.equal(detail.endedBy.actorLabel, 'Not recorded');

  await endSession('b/1', 'Verified complete');
  assert.equal(calls[2].url, '/operations/sessions/b%2F1/end');
  assert.equal(calls[2].body.reason, 'Verified complete');
});
