import {
  Body,
  Controller,
  Get,
  Optional,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { BookingStatus } from '@prisma/client';
import type { Request, Response } from 'express';
import { AllowModule } from '@/common/decorators/auth.decorators';
import { AuditLog } from '@/common/decorators/audit-log.decorator';
import { AuthStaffPayload, CurrentUser } from '@/common/decorators/current-user.decorator';
import { OperationsApiService } from './operations-api.service';
import { MatchmakingConfigDto } from './dto/matchmaking-config.dto';
import { OverrideDisputeRefundDto, UpdateDisputeStatusDto } from './dto/dispute.dto';
import { EndSessionDto } from './dto/session-action.dto';
import { requireGlobal, scopedCities } from '@/common/auth/city-scope';
import { SessionsRealtimeService } from '@/modules/internal-sync/sessions-realtime.service';
import { STARTED_ACTIVE_STATUSES } from './session-view.util';

@Controller()
export class OperationsApiController {
  constructor(
    private readonly service: OperationsApiService,
    @Optional() private readonly sessionsRealtime?: SessionsRealtimeService,
  ) {}

  @Get(['operations/matchmaking', 'operations/matchmaking/config'])
  @AllowModule('matchmaking')
  getMatchmakingConfig() {
    return this.service.getMatchmakingConfig();
  }

  @Put('operations/matchmaking/config')
  @AllowModule('matchmaking')
  @AuditLog({
    action: 'UPDATE_MATCHMAKING_CONFIG',
    module: 'matchmaking',
    resourceType: 'AppConfig',
  })
  updateMatchmakingConfig(
    @Body() dto: MatchmakingConfigDto,
    @CurrentUser() user: AuthStaffPayload,
  ) {
    requireGlobal(user);
    return this.service.updateMatchmakingConfig(dto);
  }

  @Get('operations/active-sessions')
  @AllowModule('ops.activeSessions')
  activeSessions(@CurrentUser() user: AuthStaffPayload) {
    // Paid/confirmed pre-start bookings (ARRIVING) are excluded until session start is confirmed.
    return this.service.listBookings(STARTED_ACTIVE_STATUSES, user);
  }

  @Get('operations/sessions/stream')
  @AllowModule('ops.activeSessions')
  streamSessions(@CurrentUser() user: AuthStaffPayload, @Req() req: Request, @Res() res: Response) {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const scopedCityIds = scopedCities(user);
    const writeEvent = (eventName: string, data: unknown) => {
      if (res.writableEnded || res.destroyed) return;
      res.write(`event: ${eventName}\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    writeEvent('connected', { connectedAt: new Date().toISOString() });

    const unsubscribe = this.sessionsRealtime?.subscribe((event) => {
      if (scopedCityIds && (!event.cityId || !scopedCityIds.includes(event.cityId))) {
        return;
      }
      writeEvent('session.updated', event);
    });

    const heartbeat = setInterval(() => {
      writeEvent('heartbeat', { ts: new Date().toISOString() });
    }, 20_000);

    const cleanup = () => {
      clearInterval(heartbeat);
      unsubscribe?.();
      if (!res.writableEnded && !res.destroyed) {
        res.end();
      }
    };

    req.on('close', cleanup);
    req.on('aborted', cleanup);
    res.on('close', cleanup);
  }

  @Get('operations/sessions')
  @AllowModule('ops.activeSessions')
  listSessions(
    @Query('view') view: string | undefined,
    @Query('status') status: string | undefined,
    @Query('q') q: string | undefined,
    @CurrentUser() user: AuthStaffPayload,
  ) {
    return this.service.listSessions({ view, status, q }, user);
  }

  @Get('operations/sessions/:id')
  @AllowModule('ops.activeSessions')
  getSessionDetails(@Param('id') id: string, @CurrentUser() user: AuthStaffPayload) {
    return this.service.getSessionDetails(id, user);
  }

  @Post('operations/sessions/:id/end')
  @AllowModule('ops.activeSessions')
  @AuditLog({
    action: 'ADMIN_ENDED_SESSION',
    module: 'ops.activeSessions',
    resourceType: 'Booking',
    resourceIdParam: 'id',
  })
  endSession(
    @Param('id') id: string,
    @Body() body: EndSessionDto,
    @CurrentUser() user: AuthStaffPayload,
  ) {
    return this.service.endSessionByAdmin(id, body.reason, user);
  }

  @Get('operations/completed-bookings')
  @AllowModule('ops.completed')
  completedBookings(@CurrentUser() user: AuthStaffPayload) {
    return this.service.listBookings([BookingStatus.COMPLETED], user);
  }

  @Get('operations/cancelled-bookings')
  @AllowModule('ops.cancelled')
  cancelledBookings(@CurrentUser() user: AuthStaffPayload) {
    return this.service.listBookings(
      [
        BookingStatus.CUSTOMER_CANCELLED,
        BookingStatus.COMPANION_CANCELLED,
        BookingStatus.COMPANION_EARLY_END,
        BookingStatus.REJECTED_BY_COMPANION,
        BookingStatus.NO_SHOW_CUSTOMER,
        BookingStatus.NO_SHOW_COMPANION,
        BookingStatus.ADMIN_CANCELLED,
      ],
      user,
    );
  }

  @Get(['operations/live-map', 'operations/live-map/active-bookings'])
  @AllowModule('ops.liveMap')
  @AuditLog({
    action: 'VIEW_LIVE_MAP_LOCATIONS',
    module: 'ops.liveMap',
    resourceType: 'LiveLocation',
  })
  liveMapBookings(@CurrentUser() user: AuthStaffPayload) {
    return this.service.listBookings(
      [BookingStatus.ARRIVING, BookingStatus.IN_PROGRESS, BookingStatus.EXTENDED],
      user,
    );
  }

  @Post('safety/live-sessions/:bookingId/safety-check')
  @AllowModule('safety.liveSessions')
  @AuditLog({
    action: 'TRIGGER_LIVE_SESSION_SAFETY_CHECK',
    module: 'safety.liveSessions',
    resourceType: 'Booking',
    resourceIdParam: 'bookingId',
  })
  safetyCheck(@Param('bookingId') bookingId: string, @CurrentUser() user: AuthStaffPayload) {
    return this.service.flagLiveSession(bookingId, user);
  }

  @Post('safety/live-sessions/:bookingId/resolve-sos')
  @AllowModule('safety.liveSessions')
  @AuditLog({
    action: 'RESOLVE_LIVE_SESSION_SOS',
    module: 'safety.liveSessions',
    resourceType: 'Booking',
    resourceIdParam: 'bookingId',
  })
  resolveLiveSessionSos(
    @Param('bookingId') bookingId: string,
    @CurrentUser() user: AuthStaffPayload,
  ) {
    return this.service.resolveLiveSessionSos(bookingId, user);
  }

  @Get('safety/live-sessions')
  @AllowModule('safety.liveSessions')
  @AuditLog({
    action: 'VIEW_LIVE_SAFETY_SESSIONS',
    module: 'safety.liveSessions',
    resourceType: 'LiveLocation',
  })
  liveSafetySessions(@CurrentUser() user: AuthStaffPayload) {
    return this.service.listBookings([BookingStatus.IN_PROGRESS, BookingStatus.EXTENDED], user);
  }

  @Get('operations/session-audit')
  @AllowModule('ops.sessionAudit')
  @AuditLog({
    action: 'VIEW_SESSION_AUDIT_LOGS',
    module: 'ops.sessionAudit',
    resourceType: 'SessionAuditLog',
  })
  sessionAudit(
    @Query('sessionId') sessionId: string | undefined,
    @Query('dateFrom') dateFrom: string | undefined,
    @Query('dateTo') dateTo: string | undefined,
    @CurrentUser() user: AuthStaffPayload,
  ) {
    return this.service.listSessionAudit({ sessionId, dateFrom, dateTo }, user);
  }

  @Get('bookings/disputes')
  @AllowModule('ops.disputes')
  disputes(@CurrentUser() user: AuthStaffPayload) {
    return this.service.listDisputes(user);
  }

  @Patch('bookings/disputes/:id/status')
  @AllowModule('ops.disputes')
  @AuditLog({
    action: 'UPDATE_BOOKING_DISPUTE',
    module: 'ops.disputes',
    resourceType: 'BookingDispute',
    resourceIdParam: 'id',
  })
  updateDisputeStatus(
    @Param('id') id: string,
    @Body() body: UpdateDisputeStatusDto,
    @CurrentUser() user: AuthStaffPayload,
  ) {
    return this.service.updateDisputeStatus(id, body, user);
  }

  @Post('bookings/disputes/:id/penalty-override')
  @AllowModule('ops.disputes')
  @AuditLog({
    action: 'OVERRIDE_DISPUTE_PENALTY',
    module: 'ops.disputes',
    resourceType: 'BookingDispute',
    resourceIdParam: 'id',
  })
  overridePenalty(
    @Param('id') id: string,
    @Body() body: OverrideDisputeRefundDto,
    @CurrentUser() user: AuthStaffPayload,
  ) {
    return this.service.overrideDisputePenalty(id, body, user);
  }
}
