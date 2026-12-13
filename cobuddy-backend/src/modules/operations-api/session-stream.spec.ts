import { EventEmitter } from 'node:events';
import type { Request, Response } from 'express';
import { SessionsRealtimeService } from '../internal-sync/sessions-realtime.service';
import { OperationsApiController } from './operations-api.controller';
import { OperationsApiService } from './operations-api.service';

describe('Session event visibility', () => {
  it.each([
    { role: 'CITY_OPS_MANAGER', cities: ['a'], expected: ['a'] },
    { role: 'CITY_OPS_MANAGER', cities: [], expected: [] },
    { role: 'SUPER_ADMIN', cities: [], expected: ['a', 'b', null] },
  ])('limits events to $role with scope $cities', async ({ role, cities, expected }) => {
    const realtime = new SessionsRealtimeService();
    const controller = new OperationsApiController({} as OperationsApiService, realtime);
    const req = new EventEmitter();
    const res = Object.assign(new EventEmitter(), {
      status: jest.fn(),
      setHeader: jest.fn(),
      write: jest.fn(),
      end: jest.fn(),
    });
    const user = {
      sub: 'staff-id',
      employeeId: 'ops',
      name: 'Ops',
      email: 'ops@example.test',
      roles: [role],
      cityScopeIds: cities,
    };
    controller.streamSessions(user, req as Request, res as unknown as Response);
    try {
      for (const cityId of ['a', 'b', null]) {
        await realtime.publishSessionEvent({
          type: 'session.updated',
          bookingId: 'booking',
          cityId,
          status: 'IN_PROGRESS',
          updatedAt: new Date().toISOString(),
        });
      }
      const seen = res.write.mock.calls
        .map(([line]) => String(line))
        .filter((line) => line.startsWith('data: ') && line.includes('"bookingId"'))
        .map((line) => JSON.parse(line.slice(6)).cityId);
      expect(seen).toEqual(expected);
    } finally {
      req.emit('close');
      await realtime.onModuleDestroy();
    }
  });
});
