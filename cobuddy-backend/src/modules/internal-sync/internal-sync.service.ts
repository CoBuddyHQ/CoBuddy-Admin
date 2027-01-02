import {
  Injectable,
  Logger,
  BadRequestException,
  ConflictException,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  BookingStatus,
  Prisma,
  ReviewModerationStatus,
  VerificationStatus,
  VerificationApplicantType,
  UserVerificationStatus,
  SupportTicketPriority,
  SupportTicketStatus,
} from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { SyncBookingDto } from './dto/sync-booking.dto';
import { SyncReviewDto } from './dto/sync-review.dto';
import { SyncVerificationCaseDto } from './dto/sync-verification-case.dto';
import { SyncCompanionApplicationDto } from './dto/sync-companion-application.dto';
import { SyncUserReportDto } from './dto/sync-user-report.dto';
import { SyncTicketDto, SyncTicketMessageDto } from './dto/sync-ticket.dto';
import { SyncLegalConsentDto } from './dto/sync-legal-consent.dto';
import { StopSessionLocationDto, SyncSessionLocationDto } from './dto/sync-session-location.dto';
import { AcknowledgeViolationDto, SyncAppealDto } from './dto/sync-appeal.dto';
import { SyncProfileChangeRequestDto } from './dto/sync-profile-change-request.dto';
import { createHash, randomUUID } from 'crypto';
import { SessionsRealtimeService } from './sessions-realtime.service';

// Internal S2S mirrors cannot authenticate; this is a non-credential sentinel.
const S2S_MANAGED_NO_LOGIN_HASH = '!S2S_MANAGED_NO_LOGIN!';

const TERMINAL_BOOKING_STATUSES: BookingStatus[] = [
  BookingStatus.COMPLETED,
  BookingStatus.CUSTOMER_CANCELLED,
  BookingStatus.COMPANION_CANCELLED,
  BookingStatus.COMPANION_EARLY_END,
  BookingStatus.REJECTED_BY_COMPANION,
  BookingStatus.NO_SHOW_CUSTOMER,
  BookingStatus.NO_SHOW_COMPANION,
  BookingStatus.ADMIN_CANCELLED,
];

const AUTHORIZED_SESSION_ACTORS = new Set(['CUSTOMER', 'COMPANION', 'ADMIN', 'SYSTEM']);

function parseValidTimestamp(value?: string | null): Date | null {
  if (!value || typeof value !== 'string') return null;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

@Injectable()
export class InternalSyncService {
  private readonly logger = new Logger(InternalSyncService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly sessionsRealtime?: SessionsRealtimeService,
  ) {}

  private cityLabel(value: unknown): string {
    if (typeof value === 'string') return value.trim();
    if (!value || typeof value !== 'object' || Array.isArray(value)) return '';
    const labels = value as Record<string, unknown>;
    const label = labels.en ?? Object.values(labels).find((item) => typeof item === 'string');
    return typeof label === 'string' ? label.trim() : '';
  }

  private async resolveActiveCity(
    cityId?: string,
    cityName?: string,
    required = false,
  ): Promise<any | null> {
    if (cityId) {
      const city = await this.prisma.city.findUnique({ where: { id: cityId } });
      if (!city?.active) throw new BadRequestException('The supplied city mapping is not active.');
      return city;
    }

    const normalizedName = cityName?.trim().toLowerCase();
    if (!normalizedName) {
      if (required) throw new BadRequestException('An existing active city mapping is required.');
      return null;
    }

    const cities = await this.prisma.city.findMany({ where: { active: true } });
    const city = cities.find(
      (candidate) =>
        candidate.cityCode.trim().toLowerCase() === normalizedName ||
        this.cityLabel(candidate.name).toLowerCase() === normalizedName,
    );
    if (!city) {
      if (required)
        throw new BadRequestException('No active Admin city matches the supplied city.');
      return null;
    }
    return city;
  }

  private mapBookingStatus(statusStr: string): BookingStatus {
    const s = (statusStr || '').toUpperCase();
    if (['ACCEPTED', 'CONFIRMED', 'ARRIVING', 'UPCOMING'].includes(s)) {
      return BookingStatus.ARRIVING;
    }
    if (['IN_PROGRESS', 'ACTIVE', 'CHECKED_IN'].includes(s)) {
      return BookingStatus.IN_PROGRESS;
    }
    if (['EXTENDED', 'EXTENDING'].includes(s)) {
      return BookingStatus.EXTENDED;
    }
    if (['COMPLETED'].includes(s)) {
      return BookingStatus.COMPLETED;
    }
    if (['CANCELLED', 'CUSTOMER_CANCELLED'].includes(s)) {
      return BookingStatus.CUSTOMER_CANCELLED;
    }
    if (['COMPANION_CANCELLED'].includes(s)) {
      return BookingStatus.COMPANION_CANCELLED;
    }
    if (['COMPANION_EARLY_END', 'ENDED_EARLY'].includes(s)) {
      return BookingStatus.COMPANION_EARLY_END;
    }
    if (['ADMIN_CANCELLED'].includes(s)) {
      return BookingStatus.ADMIN_CANCELLED;
    }
    if (['REJECTED', 'REJECTED_BY_COMPANION', 'DECLINED'].includes(s)) {
      return BookingStatus.REJECTED_BY_COMPANION;
    }
    if (['NO_SHOW_CUSTOMER', 'NO_SHOW'].includes(s)) {
      return BookingStatus.NO_SHOW_CUSTOMER;
    }
    if (['NO_SHOW_COMPANION'].includes(s)) {
      return BookingStatus.NO_SHOW_COMPANION;
    }
    if (['PENDING', 'REQUESTED', 'COUNTER_PROPOSED', 'PENDING_COMPANION_ACCEPT'].includes(s)) {
      return BookingStatus.PENDING_COMPANION_ACCEPT;
    }
    throw new BadRequestException('Unsupported source booking status');
  }

  private async assertUniqueMirrorPhone(
    model: 'customer' | 'companion',
    phone: string,
    expectedId: string,
    context: string,
  ): Promise<void> {
    const existingByPhone =
      model === 'customer'
        ? await this.prisma.customer?.findUnique?.({
            where: { phone },
            select: { id: true },
          })
        : await this.prisma.companion?.findUnique?.({
            where: { phone },
            select: { id: true },
          });
    if (existingByPhone && existingByPhone.id !== expectedId) {
      const roleLabel = model === 'customer' ? 'Customer' : 'Companion';
      this.logger.warn(
        `[Admin S2S Sync] ${roleLabel} phone conflict during ${context} (incoming=${expectedId}, existing=${existingByPhone.id}).`,
      );
      throw new ConflictException(
        `${roleLabel} phone is already mapped to a different Admin mirror ID; reconcile identity before syncing.`,
      );
    }
  }

  private async refreshParticipantMirrorNames(
    customerId?: string | null,
    companionId?: string | null,
    dto?: SyncBookingDto,
  ) {
    try {
      if (customerId && dto?.customerName?.trim() && this.prisma.customer?.findUnique) {
        const currentCustomer = await this.prisma.customer.findUnique({
          where: { id: customerId },
          select: { id: true, name: true },
        });
        if (currentCustomer && currentCustomer.name !== dto.customerName.trim()) {
          await this.prisma.customer.update({
            where: { id: customerId },
            data: { name: dto.customerName.trim() },
          });
        }
      }
      if (companionId && dto?.companionName?.trim() && this.prisma.companion?.findUnique) {
        const currentCompanion = await this.prisma.companion.findUnique({
          where: { id: companionId },
          select: { id: true, name: true },
        });
        if (currentCompanion && currentCompanion.name !== dto.companionName.trim()) {
          await this.prisma.companion.update({
            where: { id: companionId },
            data: { name: dto.companionName.trim() },
          });
        }
      }
    } catch {
      // Non-blocking mirror refresh
    }
  }

  private buildAuthorizedAuditMetadata(dto: SyncBookingDto, mappedStatus: BookingStatus) {
    const rawActorType = dto.actorType?.trim().toUpperCase() || null;
    const rawEndedByActorType = dto.endedByActorType?.trim().toUpperCase() || null;
    const verifiedEndedBy = TERMINAL_BOOKING_STATUSES.includes(mappedStatus)
      ? rawEndedByActorType && AUTHORIZED_SESSION_ACTORS.has(rawEndedByActorType)
        ? rawEndedByActorType
        : rawActorType && AUTHORIZED_SESSION_ACTORS.has(rawActorType)
          ? rawActorType
          : null
      : null;

    const actorType =
      verifiedEndedBy ||
      (rawActorType && AUTHORIZED_SESSION_ACTORS.has(rawActorType)
        ? rawActorType
        : rawActorType || 'MOBILE_APP');
    const actorId = (verifiedEndedBy ? dto.endedByActorId || dto.actorId : dto.actorId) || null;

    const sessionId = dto.companionSessionId || dto.sessionId || dto.customerSessionId || null;
    const actualStart =
      parseValidTimestamp(dto.actualStartTime || dto.startedAt)?.toISOString() || null;
    const actualEnd = parseValidTimestamp(dto.actualEndTime || dto.endedAt)?.toISOString() || null;
    const eventTimestamp =
      parseValidTimestamp(
        dto.eventTimestamp ||
          dto.endedAt ||
          dto.actualEndTime ||
          dto.startedAt ||
          dto.actualStartTime,
      )?.toISOString() || new Date().toISOString();

    return {
      actorType,
      actorId,
      verifiedEndedBy,
      verifiedEndedById: verifiedEndedBy ? dto.endedByActorId || dto.actorId || null : null,
      details: {
        ...(dto.eventId ? { eventId: dto.eventId } : {}),
        sourceStatus: dto.status,
        adminStatus: mappedStatus,
        ...(sessionId ? { sessionId } : {}),
        ...(dto.customerSessionId ? { customerSessionId: dto.customerSessionId } : {}),
        ...(dto.companionSessionId ? { companionSessionId: dto.companionSessionId } : {}),
        ...(actualStart ? { actualStart } : {}),
        ...(actualEnd ? { actualEnd } : {}),
        ...(verifiedEndedBy ? { endedByActorType: verifiedEndedBy } : {}),
        ...(verifiedEndedBy && (dto.endedByActorId || dto.actorId)
          ? { endedByActorId: dto.endedByActorId || dto.actorId }
          : {}),
        ...(dto.cancelReason ? { cancelReason: dto.cancelReason } : {}),
        eventTimestamp,
        syncedAt: new Date().toISOString(),
      },
    };
  }

  async syncBooking(dto: SyncBookingDto): Promise<any> {
    this.logger.log(`[Admin S2S Sync] Syncing booking ${dto.bookingId} with status ${dto.status}`);

    const mappedStatus = this.mapBookingStatus(dto.status);
    const explicitEventDate = parseValidTimestamp(
      dto.eventTimestamp ||
        dto.endedAt ||
        dto.actualEndTime ||
        dto.startedAt ||
        dto.actualStartTime,
    );

    // Fast path: If booking already exists in Admin DB, update status and audit log directly
    const existingBooking = await this.prisma.booking.findUnique({
      where: { id: dto.bookingId },
    });

    if (existingBooking) {
      await this.refreshParticipantMirrorNames(
        existingBooking.customerId,
        existingBooking.companionId,
        dto,
      );

      if (dto.eventId?.trim() && this.prisma.sessionAuditLog?.findMany) {
        const recentLogs = await this.prisma.sessionAuditLog
          .findMany({
            where: { bookingId: existingBooking.id },
            orderBy: { timestamp: 'desc' },
            take: 10,
          })
          .catch(() => []);
        if (
          recentLogs.some(
            (l: any) =>
              l?.details &&
              typeof l.details === 'object' &&
              (l.details as any).eventId === dto.eventId!.trim(),
          )
        ) {
          return {
            success: true,
            ignored: true,
            duplicate: true,
            bookingId: existingBooking.id,
            status: existingBooking.status,
          };
        }
      }

      const existingIsTerminal = TERMINAL_BOOKING_STATUSES.includes(existingBooking.status);
      const isForwardTerminal =
        !existingIsTerminal && TERMINAL_BOOKING_STATUSES.includes(mappedStatus);
      const isStatusRegression =
        (existingIsTerminal && existingBooking.status !== mappedStatus) ||
        (['IN_PROGRESS', 'EXTENDED'].includes(existingBooking.status) &&
          ['ARRIVING', 'PENDING_COMPANION_ACCEPT'].includes(mappedStatus));
      const isOlderDelayedEvent =
        !isForwardTerminal &&
        Boolean(explicitEventDate) &&
        existingBooking.statusChangedAt instanceof Date &&
        explicitEventDate!.getTime() < existingBooking.statusChangedAt.getTime() &&
        existingBooking.status !== mappedStatus;

      const parsedNextEnd = parseValidTimestamp(dto.endTime);
      const nextDuration =
        typeof dto.durationMins === 'number' &&
        Number.isInteger(dto.durationMins) &&
        dto.durationMins > 0
          ? dto.durationMins
          : null;
      const hasScheduleOrAmountUpdate =
        Boolean(
          parsedNextEnd && parsedNextEnd.getTime() !== existingBooking.endTime?.getTime?.(),
        ) ||
        Boolean(nextDuration !== null && nextDuration !== existingBooking.durationMins) ||
        (dto.bookingAmount !== undefined &&
          Number(dto.bookingAmount) !== Number(existingBooking.bookingAmount)) ||
        (dto.platformFeeAmount !== undefined &&
          Number(dto.platformFeeAmount) !== Number(existingBooking.platformFeeAmount)) ||
        (dto.companionNetAmount !== undefined &&
          Number(dto.companionNetAmount) !== Number(existingBooking.companionNetAmount));

      const auditMeta = this.buildAuthorizedAuditMetadata(dto, mappedStatus);
      const hasSameStatusWithoutChanges =
        existingBooking.status === mappedStatus &&
        !hasScheduleOrAmountUpdate &&
        (!dto.paymentStatus || dto.paymentStatus === existingBooking.paymentStatus) &&
        (!dto.cancelReason || dto.cancelReason === existingBooking.adminCancelNote) &&
        !auditMeta.details.sessionId &&
        !auditMeta.verifiedEndedBy;

      if (hasSameStatusWithoutChanges || isStatusRegression || isOlderDelayedEvent) {
        return {
          success: true,
          ignored: true,
          bookingId: existingBooking.id,
          status: existingBooking.status,
        };
      }

      const existingMs =
        existingBooking.statusChangedAt instanceof Date
          ? existingBooking.statusChangedAt.getTime()
          : 0;
      const nextChangedAt = explicitEventDate
        ? new Date(Math.max(existingMs, explicitEventDate.getTime()))
        : new Date();

      const parseStrictVenueCoord = (v: unknown): number | null => {
        if (typeof v === 'number') return Number.isFinite(v) ? v : null;
        if (typeof v === 'string' && v.trim() !== '') {
          const n = Number(v.trim());
          return Number.isFinite(n) ? n : null;
        }
        return null;
      };
      const nextVenueLat = parseStrictVenueCoord(dto.venueLat);
      const nextVenueLng = parseStrictVenueCoord(dto.venueLng);
      const hasNextVenueCoords =
        nextVenueLat !== null &&
        nextVenueLng !== null &&
        Math.abs(nextVenueLat) <= 90 &&
        Math.abs(nextVenueLng) <= 180 &&
        !(nextVenueLat === 0 && nextVenueLng === 0);
      const hasVenueUpdate = Boolean(
        dto.venueName ||
        dto.venueAddress ||
        dto.venueArea ||
        dto.venueCity ||
        hasNextVenueCoords ||
        dto.venuePlaceId ||
        dto.bookingMode ||
        dto.acceptExpiresAt ||
        dto.paymentDueAt ||
        dto.policyVersion ||
        dto.deliveryStatus,
      );
      const prevVenueSnapshot =
        existingBooking.venueSnapshot && typeof existingBooking.venueSnapshot === 'object'
          ? (existingBooking.venueSnapshot as Record<string, any>)
          : {};
      const mergedVenueSnapshot = hasVenueUpdate
        ? {
            ...prevVenueSnapshot,
            ...(dto.venueName ? { name: dto.venueName } : {}),
            ...(dto.venueAddress ? { address: dto.venueAddress } : {}),
            ...(dto.venueArea ? { area: dto.venueArea } : {}),
            ...(dto.venueCity ? { city: dto.venueCity } : {}),
            ...(hasNextVenueCoords ? { lat: nextVenueLat, lng: nextVenueLng } : {}),
            ...(dto.venuePlaceId ? { placeId: dto.venuePlaceId } : {}),
            ...(dto.bookingMode ? { bookingMode: dto.bookingMode } : {}),
            ...(dto.acceptExpiresAt ? { acceptExpiresAt: dto.acceptExpiresAt } : {}),
            ...(dto.paymentDueAt ? { paymentDueAt: dto.paymentDueAt } : {}),
            ...(dto.policyVersion ? { policyVersion: dto.policyVersion } : {}),
            ...(dto.deliveryStatus ? { deliveryStatus: dto.deliveryStatus } : {}),
          }
        : undefined;

      const updated = await this.prisma.booking.update({
        where: { id: dto.bookingId, status: existingBooking.status },
        data: {
          status: mappedStatus,
          statusChangedAt: nextChangedAt,
          ...(mergedVenueSnapshot ? { venueSnapshot: mergedVenueSnapshot } : {}),
          ...(parsedNextEnd ? { endTime: parsedNextEnd } : {}),
          ...(nextDuration !== null ? { durationMins: nextDuration } : {}),
          ...(dto.bookingAmount !== undefined &&
          Number.isFinite(Number(dto.bookingAmount)) &&
          Number(dto.bookingAmount) >= 0
            ? { bookingAmount: Number(dto.bookingAmount) }
            : {}),
          ...(dto.platformFeeAmount !== undefined &&
          Number.isFinite(Number(dto.platformFeeAmount)) &&
          Number(dto.platformFeeAmount) >= 0
            ? { platformFeeAmount: Number(dto.platformFeeAmount) }
            : {}),
          ...(dto.companionNetAmount !== undefined &&
          Number.isFinite(Number(dto.companionNetAmount)) &&
          Number(dto.companionNetAmount) >= 0
            ? { companionNetAmount: Number(dto.companionNetAmount) }
            : {}),
          ...(dto.paymentStatus ? { paymentStatus: dto.paymentStatus } : {}),
          ...(dto.cancelReason ? { adminCancelNote: dto.cancelReason } : {}),
        },
      });

      try {
        await this.prisma.sessionAuditLog.create({
          data: {
            bookingId: updated.id,
            eventType: `S2S_SYNC_${mappedStatus}`,
            actorId: auditMeta.actorId,
            actorType: auditMeta.actorType,
            details: auditMeta.details,
          },
        });
        if (TERMINAL_BOOKING_STATUSES.includes(mappedStatus)) {
          await this.prisma.sessionAuditLog.create({
            data: {
              bookingId: updated.id,
              eventType: 'LIVE_LOCATION_STOPPED',
              actorId: auditMeta.verifiedEndedById || null,
              actorType: 'SYSTEM',
              details: {
                consentGranted: false,
                reason: `booking_${mappedStatus.toLowerCase()}`,
                stoppedAt: new Date().toISOString(),
              },
            },
          });
        }
      } catch {
        // Non-blocking
      }

      const realtimeUpdatedAt = new Date(
        Math.max(
          updated.statusChangedAt?.getTime?.() || 0,
          updated.updatedAt?.getTime?.() || 0,
          Date.now(),
        ),
      ).toISOString();

      void this.sessionsRealtime?.publishSessionEvent({
        eventId: dto.eventId,
        type: TERMINAL_BOOKING_STATUSES.includes(mappedStatus)
          ? 'session.ended'
          : 'session.updated',
        bookingId: updated.id,
        sessionId: auditMeta.details.sessionId || null,
        status: updated.status,
        cityId: updated.cityId || existingBooking.cityId || null,
        updatedAt: realtimeUpdatedAt,
        actorType: auditMeta.verifiedEndedBy || auditMeta.actorType,
        source: 's2s-sync',
      });

      return {
        success: true,
        message: 'Booking status successfully updated in Admin Database',
        bookingId: updated.id,
        status: updated.status,
      };
    }

    if (!dto.customerId || !dto.companionId) {
      throw new BadRequestException('Authoritative customer and companion mapping is required.');
    }
    if (
      !dto.startTime ||
      !dto.endTime ||
      !Number.isInteger(dto.durationMins) ||
      dto.durationMins! <= 0 ||
      !dto.activityName?.trim() ||
      !dto.venueName?.trim() ||
      !dto.paymentStatus?.trim() ||
      dto.bookingAmount === undefined ||
      dto.platformFeeAmount === undefined ||
      dto.companionNetAmount === undefined
    ) {
      throw new BadRequestException('A complete authoritative booking snapshot is required.');
    }
    const startTime = new Date(dto.startTime);
    const endTime = new Date(dto.endTime);
    const amounts = [dto.bookingAmount, dto.platformFeeAmount, dto.companionNetAmount];
    if (
      !Number.isFinite(startTime.getTime()) ||
      !Number.isFinite(endTime.getTime()) ||
      endTime <= startTime ||
      amounts.some((amount) => !Number.isFinite(amount) || amount < 0)
    ) {
      throw new BadRequestException(
        'The authoritative booking snapshot contains invalid dates or amounts.',
      );
    }

    // Resolve only an existing city from the upstream identity; never assign a
    // booking to an arbitrary active city or create a default city at runtime.
    const city = await this.resolveActiveCity(dto.cityId, dto.cityName || dto.venueCity, true);

    // Resolve both identities before writing either one, so incomplete input
    // cannot leave a partially-created Admin mirror.
    const [existingCustomer, existingCompanion] = await Promise.all([
      this.prisma.customer.findUnique({ where: { id: dto.customerId } }),
      this.prisma.companion.findUnique({ where: { id: dto.companionId } }),
    ]);
    if (!existingCustomer && (!dto.customerName?.trim() || !dto.customerPhone?.trim())) {
      throw new BadRequestException(
        'Real customer name and phone are required to create an Admin mirror.',
      );
    }
    if (!existingCompanion && (!dto.companionName?.trim() || !dto.companionPhone?.trim())) {
      throw new BadRequestException(
        'Real companion name and phone are required to create an Admin mirror.',
      );
    }

    // Create mirrors only from actual source identity data.
    let customer = existingCustomer;
    if (!customer) {
      const customerPhone = dto.customerPhone!.trim();
      await this.assertUniqueMirrorPhone(
        'customer',
        customerPhone,
        dto.customerId,
        `syncBooking:${dto.bookingId}`,
      );
      customer = await this.prisma.customer.create({
        data: {
          id: dto.customerId,
          name: dto.customerName!.trim(),
          phone: customerPhone,
          passwordHash: S2S_MANAGED_NO_LOGIN_HASH,
          status: 'ACTIVE',
          verificationStatus: UserVerificationStatus.PENDING,
          cityId: city.id,
        },
      });
    } else if (customer && dto.customerName && customer.name !== dto.customerName) {
      await this.prisma.customer.update({
        where: { id: customer.id },
        data: { name: dto.customerName },
      });
    }

    // 3. Resolve or upsert Companion (ensure real name and phone)
    let companion = existingCompanion;
    if (!companion) {
      const companionPhone = dto.companionPhone!.trim();
      await this.assertUniqueMirrorPhone(
        'companion',
        companionPhone,
        dto.companionId,
        `syncBooking:${dto.bookingId}`,
      );
      companion = await this.prisma.companion.create({
        data: {
          id: dto.companionId,
          name: dto.companionName!.trim(),
          phone: companionPhone,
          passwordHash: S2S_MANAGED_NO_LOGIN_HASH,
          gender: 'UNSPECIFIED',
          status: 'ACTIVE',
          verificationStatus: UserVerificationStatus.PENDING,
          cityId: city.id,
        },
      });
    } else if (companion && dto.companionName && companion.name !== dto.companionName) {
      await this.prisma.companion.update({
        where: { id: companion.id },
        data: { name: dto.companionName },
      });
    }

    const customerId = customer.id;
    const durationMins = dto.durationMins!;

    const bookingRef = dto.bookingRef || `BK-${dto.bookingId.slice(0, 8).toUpperCase()}`;

    const parseStrictCoord = (v: unknown): number | null => {
      if (typeof v === 'number') return Number.isFinite(v) ? v : null;
      if (typeof v === 'string' && v.trim() !== '') {
        const parsed = Number(v.trim());
        return Number.isFinite(parsed) ? parsed : null;
      }
      return null;
    };
    const rawVenueLat = parseStrictCoord(dto.venueLat);
    const rawVenueLng = parseStrictCoord(dto.venueLng);
    const hasValidVenueCoords =
      rawVenueLat !== null &&
      rawVenueLng !== null &&
      Math.abs(rawVenueLat) <= 90 &&
      Math.abs(rawVenueLng) <= 180 &&
      !(rawVenueLat === 0 && rawVenueLng === 0);
    const venueLat = hasValidVenueCoords ? rawVenueLat : null;
    const venueLng = hasValidVenueCoords ? rawVenueLng : null;
    const venueSnapshot = {
      name: dto.venueName,
      address: dto.venueAddress || '',
      area: dto.venueArea || '',
      city: dto.venueCity || this.cityLabel(city.name),
      ...(venueLat !== null && venueLng !== null ? { lat: venueLat, lng: venueLng } : {}),
      ...(dto.venuePlaceId ? { placeId: dto.venuePlaceId } : {}),
      ...(dto.bookingMode ? { bookingMode: dto.bookingMode } : {}),
      ...(dto.acceptExpiresAt ? { acceptExpiresAt: dto.acceptExpiresAt } : {}),
      ...(dto.paymentDueAt ? { paymentDueAt: dto.paymentDueAt } : {}),
      ...(dto.policyVersion ? { policyVersion: dto.policyVersion } : {}),
      ...(dto.deliveryStatus ? { deliveryStatus: dto.deliveryStatus } : {}),
    };

    const initialChangedAt = explicitEventDate || new Date();
    let booking: any;
    try {
      booking = await this.prisma.booking.upsert({
        where: { id: dto.bookingId },
        // Guard against concurrent-create races: never clobber venueSnapshot or regress status.
        update: {
          ...(companion ? { companionId: companion.id } : {}),
        },
        create: {
          id: dto.bookingId,
          bookingRef,
          customerId,
          companionId: companion ? companion.id : null,
          cityId: city.id,
          activityLabel: dto.activityName,
          venueSnapshot,
          startTime,
          endTime,
          durationMins,
          status: mappedStatus,
          statusChangedAt: initialChangedAt,
          bookingAmount: new Prisma.Decimal(dto.bookingAmount),
          platformFeeAmount: new Prisma.Decimal(dto.platformFeeAmount),
          companionNetAmount: new Prisma.Decimal(dto.companionNetAmount),
          paymentStatus: dto.paymentStatus,
        },
      });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        return this.syncBooking(dto);
      }
      throw err;
    }

    // The Admin S2S booking payload is a status projection, not payment proof.
    // Do not invent wallet charges, Razorpay transaction IDs, matched
    // reconciliation rows, escrow schedules, or payouts here.

    const auditMeta = this.buildAuthorizedAuditMetadata(dto, mappedStatus);

    // 7. Record Session Audit Log
    try {
      await this.prisma.sessionAuditLog.create({
        data: {
          bookingId: booking.id,
          eventType: `S2S_SYNC_${mappedStatus}`,
          actorId: auditMeta.actorId,
          actorType: auditMeta.actorType,
          details: {
            ...auditMeta.details,
            scheduledStart: startTime.toISOString(),
            scheduledEnd: endTime.toISOString(),
          },
        },
      });
    } catch {
      // Non-blocking audit log
    }

    const upsertRealtimeUpdatedAt = new Date(
      Math.max(
        booking.statusChangedAt?.getTime?.() || 0,
        booking.updatedAt?.getTime?.() || 0,
        Date.now(),
      ),
    ).toISOString();

    void this.sessionsRealtime?.publishSessionEvent({
      eventId: dto.eventId,
      type: TERMINAL_BOOKING_STATUSES.includes(mappedStatus) ? 'session.ended' : 'session.created',
      bookingId: booking.id,
      sessionId: auditMeta.details.sessionId || null,
      status: booking.status,
      cityId: city.id,
      updatedAt: upsertRealtimeUpdatedAt,
      actorType: auditMeta.verifiedEndedBy || auditMeta.actorType,
      source: 's2s-sync',
    });

    return {
      success: true,
      message: 'Booking successfully synchronized to Admin Database',
      bookingId: booking.id,
      status: booking.status,
    };
  }

  async syncReview(dto: SyncReviewDto) {
    this.logger.log(`[Admin S2S Sync] Syncing review for booking ${dto.bookingId}`);
    const customerAuthored = Boolean(dto.byCustomerId);
    const companionAuthored = Boolean(dto.byCompanionId);
    if (customerAuthored === companionAuthored) {
      throw new BadRequestException('A review must identify exactly one author.');
    }
    if (customerAuthored && !dto.toCompanionId) {
      throw new BadRequestException('A customer review must identify its companion recipient.');
    }
    if (companionAuthored && !dto.toCustomerId) {
      throw new BadRequestException('A companion review must identify its customer recipient.');
    }

    const customerId = dto.byCustomerId || dto.toCustomerId!;
    const companionId = dto.toCompanionId || dto.byCompanionId!;
    const [customer, companion] = await Promise.all([
      this.prisma.customer.findUnique({ where: { id: customerId }, select: { id: true } }),
      this.prisma.companion.findUnique({ where: { id: companionId }, select: { id: true } }),
    ]);
    if (!customer) {
      throw new NotFoundException('Review customer is not synchronized to Admin yet.');
    }
    if (!companion) {
      throw new NotFoundException('Review companion is not synchronized to Admin yet.');
    }

    const where = customerAuthored
      ? {
          bookingId_byCustomerId_toCompanionId: {
            bookingId: dto.bookingId,
            byCustomerId: dto.byCustomerId!,
            toCompanionId: dto.toCompanionId!,
          },
        }
      : {
          bookingId_byCompanionId_toCustomerId: {
            bookingId: dto.bookingId,
            byCompanionId: dto.byCompanionId!,
            toCustomerId: dto.toCustomerId!,
          },
        };
    const review = await this.prisma.review.upsert({
      where,
      // Mobile retries cannot undo an Admin decision.
      update: {},
      create: {
        bookingId: dto.bookingId,
        byCustomerId: dto.byCustomerId,
        toCompanionId: dto.toCompanionId,
        byCompanionId: dto.byCompanionId,
        toCustomerId: dto.toCustomerId,
        rating: Math.round(dto.rating),
        text: dto.text,
        tagCodes: dto.tagCodes || [],
        moderationStatus: ReviewModerationStatus.PENDING,
      },
    });

    if (
      review.rating !== Math.round(dto.rating) ||
      (review.text ?? '') !== (dto.text ?? '') ||
      JSON.stringify(review.tagCodes) !== JSON.stringify(dto.tagCodes ?? [])
    ) {
      throw new ConflictException('Review already submitted with different content.');
    }
    return {
      success: true,
      message: 'Review successfully synchronized to Admin Database',
      reviewId: review.id,
    };
  }

  // ── S2S: Sync Companion / Customer KYC to Verification Queue ──
  async syncVerificationCase(dto: SyncVerificationCaseDto) {
    this.logger.log(
      `[Admin S2S Sync] Syncing verification case for applicant ${dto.applicantId} (${dto.applicantType})`,
    );
    if (!['CUSTOMER', 'COMPANION'].includes(dto.applicantType)) {
      throw new BadRequestException('Applicant type must be CUSTOMER or COMPANION.');
    }
    if (
      !dto.documentType?.trim() ||
      // Provider-based companion verification can omit the document image.
      (dto.applicantType === 'CUSTOMER' && !dto.idDocumentUrl?.trim()) ||
      dto.idDocumentUrl?.trim().toLowerCase() === 'pending' ||
      !dto.selfieUrl?.trim() ||
      dto.selfieUrl.trim().toLowerCase() === 'pending'
    ) {
      throw new BadRequestException(
        'Real document type, document URL, and selfie URL are required.',
      );
    }
    const caseRef = dto.caseRef || ['VC', dto.applicantType, dto.applicantId].join('-');
    const prior = await this.prisma.verificationCase.findUnique({ where: { caseRef } });
    if (
      prior &&
      (prior.applicantId !== dto.applicantId || prior.applicantType !== dto.applicantType)
    )
      throw new ConflictException('Verification reference already in use.');
    const city = await this.resolveActiveCity(undefined, dto.cityName, false);

    // Ensure applicant exists in Admin DB so scope and names resolve
    if (dto.applicantType === 'COMPANION') {
      const existingComp = await this.prisma.companion.findUnique({
        where: { id: dto.applicantId },
      });
      if (!existingComp) {
        if (!dto.applicantName?.trim() || !dto.applicantPhone?.trim()) {
          throw new BadRequestException(
            'Real companion name and phone are required for a new verification applicant.',
          );
        }
        const companionPhone = dto.applicantPhone!.trim();
        await this.assertUniqueMirrorPhone(
          'companion',
          companionPhone,
          dto.applicantId,
          'syncVerificationCase',
        );
        await this.prisma.companion.create({
          data: {
            id: dto.applicantId,
            name: dto.applicantName.trim(),
            phone: companionPhone,
            passwordHash: S2S_MANAGED_NO_LOGIN_HASH,
            gender: 'UNSPECIFIED',
            status: 'ACTIVE',
            verificationStatus: UserVerificationStatus.PENDING,
            cityId: city?.id ?? null,
          },
        });
      } else if (dto.applicantName && existingComp.name !== dto.applicantName) {
        await this.prisma.companion.update({
          where: { id: dto.applicantId },
          data: { name: dto.applicantName },
        });
      }
    } else {
      const existingCust = await this.prisma.customer.findUnique({
        where: { id: dto.applicantId },
      });
      if (!existingCust) {
        if (!dto.applicantName?.trim() || !dto.applicantPhone?.trim()) {
          throw new BadRequestException(
            'Real customer name and phone are required for a new verification applicant.',
          );
        }
        const customerPhone = dto.applicantPhone!.trim();
        await this.assertUniqueMirrorPhone(
          'customer',
          customerPhone,
          dto.applicantId,
          'syncVerificationCase',
        );
        await this.prisma.customer.create({
          data: {
            id: dto.applicantId,
            name: dto.applicantName.trim(),
            phone: customerPhone,
            passwordHash: S2S_MANAGED_NO_LOGIN_HASH,
            status: 'ACTIVE',
            verificationStatus: UserVerificationStatus.PENDING,
            cityId: city?.id ?? null,
          },
        });
      }
    }

    const rawProvider = String(dto.provider || '').trim() || 'MANUAL_UPLOAD';
    const sandboxTag = dto.isSandbox
      ? `[SANDBOX] Provider: ${rawProvider} — test evidence cannot be approved as live verified.`
      : `Provider: ${rawProvider}`;
    const evidence = {
      documentType: dto.documentType,
      idDocumentUrl: dto.idDocumentUrl?.trim() || '',
      selfieUrl: dto.selfieUrl!.trim(),
      backgroundDeclarationUrl: dto.backgroundDeclarationUrl || null,
    };
    if (
      prior &&
      prior.idDocumentUrl === evidence.idDocumentUrl &&
      prior.selfieUrl === evidence.selfieUrl &&
      prior.documentType === evidence.documentType &&
      prior.backgroundDeclarationUrl === evidence.backgroundDeclarationUrl
    ) {
      return { success: true, message: 'Verification already received', caseId: prior.id, caseRef };
    }
    const data = {
      ...evidence,
      status: VerificationStatus.PENDING_MANUAL_REVIEW,
      reviewNotes: dto.isSandbox ? sandboxTag : null,
      submittedAt: new Date(),
      auditTrail: {
        create: {
          action: 'SUBMITTED',
          actor: 'MOBILE_APP',
          notes: dto.isSandbox
            ? sandboxTag
            : `Documents submitted via mobile onboarding (${sandboxTag})`,
        },
      },
    };
    const kycCase = prior
      ? await this.prisma.verificationCase.update({
          where: { id: prior.id, status: prior.status, submittedAt: prior.submittedAt },
          data: {
            ...data,
            reviewedByStaffId: null,
            decidedAt: null,
            autoRunAt: null,
            faceMatchScore: null,
            livenessPass: null,
            documentValid: null,
          },
        })
      : await this.prisma.verificationCase.create({
          data: {
            ...data,
            caseRef,
            applicantId: dto.applicantId,
            applicantType: dto.applicantType as VerificationApplicantType,
          },
        });

    return {
      success: true,
      message: 'Verification case synchronized to Admin Queue',
      caseId: kycCase.id,
      caseRef: kycCase.caseRef,
    };
  }

  // ── S2S: Sync Companion Application Onboarding Pipeline ──
  async syncCompanionApplication(dto: SyncCompanionApplicationDto) {
    if (!['SUBMITTED', 'PENDING'].includes((dto.applicationStatus || 'SUBMITTED').toUpperCase()))
      throw new BadRequestException('Only new applications may be submitted.');
    this.logger.log(`[Admin S2S Sync] Syncing companion application for ${dto.companionId}`);

    const city = await this.resolveActiveCity(undefined, dto.cityName, true);

    // Ensure companion exists in Admin DB
    const existingComp = await this.prisma.companion.findUnique({ where: { id: dto.companionId } });
    if (!existingComp) {
      await this.prisma.companion.create({
        data: {
          id: dto.companionId,
          name: `${dto.firstName} ${dto.lastName}`.trim(),
          phone: dto.phone,
          email: dto.email,
          passwordHash: S2S_MANAGED_NO_LOGIN_HASH,
          gender: 'UNSPECIFIED',
          status: 'ACTIVE',
          verificationStatus: UserVerificationStatus.PENDING,
          cityId: city.id,
        },
      });
    }

    const app = await this.prisma.companionApplication.upsert({
      where: { companionId: dto.companionId },
      update: {
        firstName: dto.firstName,
        lastName: dto.lastName,
        phone: dto.phone,
        email: dto.email,
        cityId: city.id,
        portfolioUrls: dto.portfolioUrls || [],
        cvUrl: dto.cvUrl || null,
      },
      create: {
        companionId: dto.companionId,
        firstName: dto.firstName,
        lastName: dto.lastName,
        phone: dto.phone,
        email: dto.email,
        cityId: city.id,
        applicationStatus: 'SUBMITTED',
        portfolioUrls: dto.portfolioUrls || [],
        cvUrl: dto.cvUrl || null,
      },
    });

    return {
      success: true,
      message: 'Companion application synchronized',
      applicationId: app.id,
    };
  }

  async syncUserReport(dto: SyncUserReportDto) {
    if (
      !['CUSTOMER', 'COMPANION'].includes(dto.reporterType || '') ||
      !['CUSTOMER', 'COMPANION'].includes(dto.reportedUserType || '') ||
      ['unknown', 'unknown_companion'].includes(dto.reportedUserId.trim().toLowerCase())
    ) {
      throw new BadRequestException(
        'A report must include real user IDs and explicit reporter and reported-user types.',
      );
    }
    this.logger.log('[Admin S2S Sync] Syncing user report.');
    const reportRef =
      dto.reportRef ||
      `REP-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;

    let validBookingId: string | null = null;
    if (dto.bookingId) {
      const b = await this.prisma.booking.findUnique({
        where: { id: dto.bookingId },
        select: { id: true },
      });
      if (b) validBookingId = b.id;
    }

    const report = await this.prisma.userReport.create({
      data: {
        reportRef,
        reporterId: dto.reporterId,
        reporterType: dto.reporterType!.toUpperCase(),
        reportedUserId: dto.reportedUserId,
        reportedUserType: dto.reportedUserType!.toUpperCase(),
        categoryCode: dto.categoryCode,
        description: dto.description,
        evidenceUrls: dto.evidenceUrls || [],
        bookingId: validBookingId,
        status: 'OPEN',
      },
    });

    try {
      const incidentRef = `INC-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
      await this.prisma.safetyIncident.create({
        data: {
          incidentRef,
          incidentTypeCode: dto.categoryCode,
          involvedCustomerIds:
            dto.reporterType === 'CUSTOMER' ? [dto.reporterId] : [dto.reportedUserId],
          involvedCompanionIds:
            dto.reportedUserType === 'COMPANION' ? [dto.reportedUserId] : [dto.reporterId],
          description: dto.description,
          evidenceUrls: dto.evidenceUrls || [],
          bookingId: validBookingId,
          status: 'OPEN',
        },
      });
    } catch {
      this.logger.warn('Failed to mirror report into the Admin incident queue.');
    }

    return {
      success: true,
      message: 'User report synchronized to Admin Database',
      reportId: report.id,
      reportRef: report.reportRef,
      status: report.status,
    };
  }

  async getMasterDataBundle() {
    const now = new Date();
    const [
      cities,
      areas,
      interests,
      languages,
      ticketCategories,
      incidentTypes,
      reviewTags,
      disputeReasons,
      cancellationReasons,
      placeTypes,
      sessionDurations,
      defaults,
      venues,
      kycDocumentTypes,
      communicationStyles,
      activityPaces,
      appLanguages,
      notificationCategories,
      appConfigs,
      rankingConfig,
      specialEvents,
      cityLaunches,
      publishedPolicies,
      trainingModules,
      announcements,
    ] = await Promise.all([
      this.prisma.city.findMany({
        where: { active: true },
        include: { areas: { where: { active: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.area.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
      this.prisma.interest.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
      this.prisma.spokenLanguage.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
      this.prisma.ticketCategory.findMany({ where: { active: true } }),
      this.prisma.incidentType.findMany({ where: { active: true } }),
      this.prisma.reviewTagOption.findMany({ where: { active: true } }),
      this.prisma.disputeReason.findMany({ where: { active: true } }),
      this.prisma.cancellationReason.findMany({ where: { active: true } }),
      this.prisma.placeTypeConfig.findMany({ where: { isAllowed: true } }),
      this.prisma.sessionDurationOption.findMany({
        where: { active: true },
        orderBy: { minutes: 'asc' },
      }),
      this.prisma.systemDefault.findUnique({ where: { id: 'singleton' } }),
      this.prisma.venue.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
      this.prisma.kYCDocumentType.findMany({ where: { active: true }, orderBy: { code: 'asc' } }),
      this.prisma.communicationStyleOption.findMany({ where: { active: true } }),
      this.prisma.activityPaceOption.findMany({ where: { active: true } }),
      this.prisma.appLanguage.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
      this.prisma.notificationCategoryOption.findMany({ where: { active: true } }),
      this.prisma.appConfig
        .findMany({
          where: {
            configKey: {
              in: [
                'admin-system-config',
                'admin-app-config',
                'platform.legal',
                'discovery.ui',
                'operations.waitlist',
                'operations.matchmaking',
                'booking_policy',
              ],
            },
          },
        })
        .catch(() => []),
      this.prisma.discoveryRankingConfig
        .findUnique({ where: { id: 'singleton' } })
        .catch(() => null),
      this.prisma.specialEvent
        .findMany({
          where: { active: true, endDate: { gte: now } },
          include: { city: { select: { id: true, name: true, cityCode: true } } },
          orderBy: { startDate: 'asc' },
        })
        .catch(() => []),
      this.prisma.cityLaunch
        .findMany({
          include: {
            city: { select: { id: true, name: true, cityCode: true, state: true, active: true } },
          },
          orderBy: { targetLaunchDate: 'asc' },
        })
        .catch(() => []),
      this.prisma.policyDocument
        .findMany({
          where: { publishStatus: 'PUBLISHED' },
          orderBy: { updatedAt: 'desc' },
        })
        .catch(() => []),
      this.prisma.trainingModule
        .findMany({
          where: { active: true, publishStatus: 'PUBLISHED' },
          orderBy: { createdAt: 'asc' },
        })
        .catch(() => []),
      this.prisma.announcement
        .findMany({
          where: {
            isPublished: true,
            publishedAt: { lte: now },
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          },
          orderBy: { createdAt: 'desc' },
          take: 25,
        })
        .catch(() => []),
    ]);

    const configByKey = new Map<string, any>(appConfigs.map((row) => [row.configKey, row.value]));

    return {
      success: true,
      data: {
        cities: cities.map((c) => ({
          id: c.id,
          cityCode: c.cityCode,
          name: this.cityLabel(c.name),
          nameI18n: c.name,
          state: c.state,
          lat: c.lat,
          lng: c.lng,
          serviceHoursOpen: c.serviceHoursOpen || defaults?.serviceHoursOpen || '08:00',
          serviceHoursClose: c.serviceHoursClose || defaults?.serviceHoursClose || '23:00',
          areas: (c.areas || []).map((a) => ({
            id: a.id,
            cityId: a.cityId,
            name: this.cityLabel(a.name),
            nameI18n: a.name,
            lat: a.lat ?? null,
            lng: a.lng ?? null,
          })),
        })),
        areas: areas.map((a) => ({
          id: a.id,
          name: this.cityLabel(a.name),
          nameI18n: a.name,
          cityId: a.cityId,
          lat: a.lat ?? null,
          lng: a.lng ?? null,
        })),
        interests: interests.map((i) => ({
          id: i.id,
          name: this.cityLabel(i.name),
          nameI18n: i.name,
          category: i.type,
          icon: i.icon,
          basePriceMultiplier: i.basePriceMultiplier,
          multiplier: i.basePriceMultiplier,
        })),
        languages: languages.map((l) => ({
          code: l.code,
          name: this.cityLabel(l.name),
          nameI18n: l.name,
        })),
        appLanguages: appLanguages.map((al) => ({ id: al.id, code: al.code, name: al.name })),
        venues: venues.map((v) => ({
          id: v.id,
          name: v.name,
          placeType: v.placeType,
          cityId: v.cityId,
          address: v.address,
          photoUrl: v.photoUrl,
          lat: v.lat,
          lng: v.lng,
        })),
        kycDocumentTypes: kycDocumentTypes.map((k) => ({
          id: k.id,
          code: k.code,
          name: this.cityLabel(k.label),
          labelI18n: k.label,
          requiresBackDoc: ['AADHAAR', 'DL', 'DRIVING_LICENSE', 'VOTER_ID'].includes(
            k.code.toUpperCase(),
          ),
        })),
        communicationStyles: communicationStyles.map((c) => ({
          id: c.id,
          code: c.code,
          label: this.cityLabel(c.label),
          labelI18n: c.label,
        })),
        activityPaces: activityPaces.map((a) => ({
          id: a.id,
          code: a.code,
          label: this.cityLabel(a.label),
          labelI18n: a.label,
        })),
        ticketCategories: ticketCategories.map((t) => ({
          ...t,
          labelText: this.cityLabel(t.label),
        })),
        incidentTypes: incidentTypes.map((t) => ({
          ...t,
          labelText: this.cityLabel(t.label),
        })),
        reviewTags: reviewTags.map((t) => ({
          ...t,
          labelText: this.cityLabel(t.label),
        })),
        disputeReasons: disputeReasons.map((r) => ({
          ...r,
          labelText: this.cityLabel(r.label),
        })),
        cancellationReasons: cancellationReasons.map((r) => ({
          ...r,
          labelText: this.cityLabel(r.label),
        })),
        notificationCategories: notificationCategories.map((n) => ({
          ...n,
          labelText: this.cityLabel(n.label),
        })),
        placeTypes,
        sessionDurations: sessionDurations.map((d) => ({
          ...d,
          labelText: this.cityLabel(d.label),
        })),
        defaults,
        systemConfig: configByKey.get('admin-system-config') ?? null,
        appConfig: configByKey.get('admin-app-config') ?? null,
        legalSettings: configByKey.get('platform.legal') ?? null,
        discoveryUi: configByKey.get('discovery.ui') ?? null,
        waitlistConfig: configByKey.get('operations.waitlist') ?? null,
        matchmakingConfig: configByKey.get('operations.matchmaking') ?? null,
        bookingPolicy: configByKey.get('booking_policy') ?? null,
        rankingConfig,
        specialEvents: specialEvents.map((e) => ({
          id: e.id,
          cityId: e.cityId,
          cityName: this.cityLabel(e.city?.name),
          title: this.cityLabel(e.title),
          titleI18n: e.title,
          description: this.cityLabel(e.description),
          descriptionI18n: e.description,
          bannerUrl: e.bannerUrl,
          imageUrl: e.bannerUrl,
          linkedCategory: e.linkedCategory,
          startDate: e.startDate,
          endDate: e.endDate,
          discountPct: e.discountPct,
          featured: e.featured,
        })),
        cityLaunches: cityLaunches.map((l) => ({
          id: l.id,
          cityId: l.cityId,
          cityCode: l.city?.cityCode,
          cityName: this.cityLabel(l.city?.name),
          region: l.city?.state,
          status: l.status,
          targetLaunchDate: l.targetLaunchDate,
          managerName: l.managerName,
        })),
        publishedPolicies: publishedPolicies.map((p) => ({
          id: p.id,
          docKey: p.docKey,
          type: p.docKey,
          version: p.version,
          title: this.cityLabel(p.titleI18n ?? p.title),
          titleI18n: p.titleI18n ?? { en: p.title },
          content: this.cityLabel(p.contentI18n ?? p.content),
          contentI18n: p.contentI18n ?? { en: p.content },
          effectiveOn: p.effectiveOn,
          updatedAt: p.updatedAt,
        })),
        trainingModules: trainingModules.map((t) => ({
          id: t.id,
          moduleId: t.id,
          title: this.cityLabel(t.titleI18n ?? t.title),
          titleI18n: t.titleI18n ?? { en: t.title },
          content: t.contentI18n ?? {},
          category: t.category,
          audience: t.audience,
          contentUrl: t.contentUrl,
          passPctReq: t.passPctReq,
          quizJson: t.quizJson,
          updatedAt: t.updatedAt,
        })),
        announcements: announcements.map((a) => ({
          id: a.id,
          title: this.cityLabel(a.title),
          message: this.cityLabel(a.body),
          category: a.category,
          targetAudience: a.targetAudience,
          targetCityIds: a.targetCityIds,
          publishedAt: a.publishedAt,
          expiresAt: a.expiresAt,
        })),
      },
      message: 'Master data bundle fetched successfully',
    };
  }

  async syncSupportTicket(dto: SyncTicketDto) {
    this.logger.log(
      `[Admin S2S Sync] Syncing support ticket from ${dto.userType} (${dto.userId}): ${dto.subject}`,
    );

    let customerId: string | null = null;
    let companionId: string | null = null;
    let userName = dto.userName;

    if (dto.userType === 'CUSTOMER') {
      const customer = await this.prisma.customer.findUnique({ where: { id: dto.userId } });
      if (customer) {
        customerId = customer.id;
        if (!userName) userName = customer.name;
      }
    } else if (dto.userType === 'COMPANION') {
      const companion = await this.prisma.companion.findUnique({ where: { id: dto.userId } });
      if (companion) {
        companionId = companion.id;
        if (!userName) userName = companion.name;
      }
    }

    if (!userName) {
      userName = dto.userType === 'CUSTOMER' ? 'Customer' : 'Companion';
    }

    let priority: SupportTicketPriority = SupportTicketPriority.MEDIUM;
    if (dto.priority) {
      const p = dto.priority.toUpperCase();
      if (p === 'LOW') priority = SupportTicketPriority.LOW;
      else if (p === 'HIGH') priority = SupportTicketPriority.HIGH;
      else if (p === 'CRITICAL' || p === 'URGENT') priority = SupportTicketPriority.CRITICAL;
      else priority = SupportTicketPriority.MEDIUM;
    }

    const ticketId = dto.ticketId || randomUUID();
    const existing = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      include: { messages: true },
    });

    if (existing) {
      if (dto.message) {
        const msgExists = existing.messages.some((m) => m.message === dto.message);
        if (!msgExists) {
          await this.prisma.ticketMessage.create({
            data: {
              ticketId: existing.id,
              senderId: dto.userId,
              senderType: dto.userType,
              message: dto.message,
            },
          });
        }
      }
      return {
        success: true,
        message: 'Ticket already exists in Admin, message synced',
        ticketId: existing.id,
        ticketRef: existing.ticketRef,
      };
    }

    const ticketRef = `TKT-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    const created = await this.prisma.supportTicket.create({
      data: {
        id: ticketId,
        ticketRef,
        userId: dto.userId,
        userName,
        userType: dto.userType,
        customerId,
        companionId,
        categoryCode: dto.categoryCode || 'GENERAL',
        priority,
        status: SupportTicketStatus.OPEN,
        subject: dto.subject,
        escalationLevel: 'L1',
        relatedBookingId: dto.relatedBookingId || null,
        messages: dto.message
          ? {
              create: {
                senderId: dto.userId,
                senderType: dto.userType,
                message: dto.message,
              },
            }
          : undefined,
      },
      include: { messages: true },
    });

    return {
      success: true,
      message: 'Support ticket successfully synced to Admin DB',
      ticketId: created.id,
      ticketRef: created.ticketRef,
    };
  }

  async syncTicketMessage(ticketId: string, dto: SyncTicketMessageDto) {
    this.logger.log(
      `[Admin S2S Sync] Syncing ticket message for ${ticketId} from ${dto.senderType}`,
    );

    let ticket = await this.prisma.supportTicket.findFirst({
      where: {
        OR: [{ id: ticketId }, { ticketRef: ticketId }],
      },
    });

    if (!ticket) {
      let customerId: string | null = null;
      let companionId: string | null = null;
      let userName = dto.senderType === 'CUSTOMER' ? 'Customer' : 'Companion';

      if (dto.senderType === 'CUSTOMER') {
        const c = await this.prisma.customer.findUnique({ where: { id: dto.senderId } });
        if (c) {
          customerId = c.id;
          userName = c.name;
        }
      } else if (dto.senderType === 'COMPANION') {
        const comp = await this.prisma.companion.findUnique({ where: { id: dto.senderId } });
        if (comp) {
          companionId = comp.id;
          userName = comp.name;
        }
      }

      ticket = await this.prisma.supportTicket.create({
        data: {
          id: ticketId,
          ticketRef: `TKT-${ticketId.slice(0, 8)}`,
          userId: dto.senderId,
          userName,
          userType: dto.senderType,
          customerId,
          companionId,
          categoryCode: 'CONCIERGE',
          priority: SupportTicketPriority.MEDIUM,
          status: SupportTicketStatus.OPEN,
          subject: 'Concierge Support Inquiry',
          escalationLevel: 'L1',
        },
      });
    }

    const message = await this.prisma.ticketMessage.create({
      data: {
        ticketId: ticket.id,
        senderId: dto.senderId,
        senderType: dto.senderType,
        message: dto.message,
      },
    });

    if (
      ['RESOLVED', 'CLOSED'].includes(ticket.status) &&
      ['CUSTOMER', 'COMPANION'].includes(dto.senderType)
    ) {
      await this.prisma.supportTicket.update({
        where: { id: ticket.id },
        data: { status: SupportTicketStatus.OPEN },
      });
    }

    return {
      success: true,
      message: 'Message synced to Admin ticket',
      messageId: message.id,
    };
  }

  async syncSosAlert(dto: any) {
    const hasLat =
      typeof dto.lat === 'number' && Number.isFinite(dto.lat) && Math.abs(dto.lat) <= 90;
    const hasLng =
      typeof dto.lng === 'number' && Number.isFinite(dto.lng) && Math.abs(dto.lng) <= 180;
    const hasValidCoords = hasLat && hasLng && !(Number(dto.lat) === 0 && Number(dto.lng) === 0);
    const rawAlertRef =
      typeof dto.alertRef === 'string' && dto.alertRef.trim()
        ? dto.alertRef.trim()
        : dto.id
          ? `SOS-${String(dto.id).trim()}`
          : '';
    let sosStatus: any = 'TRIGGERED';
    if (dto.status) {
      const s = String(dto.status).toUpperCase();
      if (
        [
          'TRIGGERED',
          'ACKNOWLEDGED',
          'INVESTIGATING',
          'RESOLVED_FALSE_ALARM',
          'RESOLVED_REAL_INCIDENT',
          'ESCALATED_AUTHORITIES',
        ].includes(s)
      ) {
        sosStatus = s;
      } else if (s === 'ACTIVE') {
        sosStatus = 'TRIGGERED';
      } else if (s === 'RESOLVED') {
        sosStatus = 'RESOLVED_REAL_INCIDENT';
      }
    }
    const alertRef =
      rawAlertRef ||
      `SOS-DET-${createHash('sha256')
        .update(
          `${dto.userId || ''}|${dto.userType || ''}|${dto.bookingId || 'none'}|${hasValidCoords ? `${Number(dto.lat).toFixed(4)},${Number(dto.lng).toFixed(4)}` : 'nocoords'}`,
        )
        .digest('hex')
        .slice(0, 16)
        .toUpperCase()}`;
    if (!rawAlertRef) {
      this.logger.warn(
        `SOS alert synced without alertRef/id; derived deterministic key ${alertRef}.`,
      );
    }
    // Never drop an emergency SOS if GPS is unavailable; store 0,0 sentinel only when schema requires non-null Float,
    // and UI getSosPosition/isValidAdminCoord explicitly render 0,0 as "Location unavailable".
    if (!hasValidCoords) {
      this.logger.warn(`SOS alert ${alertRef} synced without valid GPS coordinates.`);
    }
    const lat = hasValidCoords ? Number(dto.lat) : 0;
    const lng = hasValidCoords ? Number(dto.lng) : 0;
    const bookingId = dto.bookingId ? dto.bookingId : null;

    let validBookingId: string | null = null;
    if (bookingId) {
      const b = await this.prisma.booking.findUnique({ where: { id: bookingId } });
      if (b) validBookingId = b.id;
    }

    const existingSos = await this.prisma.sOSAlert
      .findUnique?.({
        where: { alertRef },
        select: { id: true, bookingId: true },
      })
      ?.catch?.(() => null);

    const isResolved =
      sosStatus === 'RESOLVED_FALSE_ALARM' || sosStatus === 'RESOLVED_REAL_INCIDENT';

    const sos = await this.prisma.sOSAlert.upsert({
      where: { alertRef },
      update: {
        ...(hasValidCoords ? { lat, lng } : {}),
        status: sosStatus,
        ...(dto.authoritiesContacted !== undefined
          ? { authoritiesContacted: Boolean(dto.authoritiesContacted) }
          : {}),
        ...(validBookingId && !existingSos?.bookingId ? { bookingId: validBookingId } : {}),
        ...(isResolved
          ? { resolvedAt: new Date(), resolvedNote: dto.note || 'Resolved by user' }
          : {}),
      },
      create: {
        alertRef,
        userId: dto.userId,
        userType: dto.userType,
        bookingId: validBookingId,
        lat,
        lng,
        status: sosStatus,
        authoritiesContacted: Boolean(dto.authoritiesContacted),
        audioClipUrl: dto.audioClipUrl || null,
        ...(isResolved
          ? { resolvedAt: new Date(), resolvedNote: dto.note || 'Resolved by user' }
          : {}),
      },
    });

    if (sos.bookingId) {
      const activeCount = await this.prisma.sOSAlert.count({
        where: {
          bookingId: sos.bookingId,
          status: { in: ['TRIGGERED', 'ACKNOWLEDGED', 'INVESTIGATING', 'ESCALATED_AUTHORITIES'] },
        },
      });
      await this.prisma.booking
        .update({
          where: { id: sos.bookingId },
          data: { sosTriggered: activeCount > 0 },
        })
        .catch(() => {});
    }

    this.logger.warn(
      `🚨 [S2S SOS Sync] Recorded SOS Alert ${sos.alertRef} from ${dto.userType} ${dto.userId}`,
    );
    return { data: sos, message: 'SOS Alert synchronized to Admin' };
  }

  async syncDispute(dto: {
    bookingId: string;
    raisedBy: string;
    reason?: string;
    description: string;
    evidenceUrls?: string[];
  }) {
    const booking = await this.prisma.booking.findFirst({
      where: { OR: [{ id: dto.bookingId }, { bookingRef: dto.bookingId }] },
    });
    if (!booking) {
      this.logger.warn(`[Admin S2S Sync] Dispute skipped: booking ${dto.bookingId} not found`);
      return { success: false, message: 'Booking not found in Admin DB' };
    }

    const reasonInput = (dto.reason || 'other').trim();
    let reasonRow = await this.prisma.disputeReason.findFirst({
      where: {
        OR: [{ id: reasonInput }, { code: reasonInput }, { code: reasonInput.toLowerCase() }],
      },
    });
    if (!reasonRow) {
      reasonRow = await this.prisma.disputeReason.findFirst();
    }
    if (!reasonRow) {
      reasonRow = await this.prisma.disputeReason.create({
        data: {
          code: reasonInput.toLowerCase().replace(/[^a-z0-9_]/g, '_') || 'other',
          label: { en: reasonInput || 'Other' },
          active: true,
        },
      });
    }

    const dispute = await this.prisma.bookingDispute.upsert({
      where: { bookingId: booking.id },
      update: {
        description: dto.description,
        evidenceUrls: dto.evidenceUrls ?? [],
        workflowStatus: 'OPEN',
        status: 'REQUESTED',
      },
      create: {
        bookingId: booking.id,
        disputeReasonId: reasonRow.id,
        raisedBy: dto.raisedBy.toUpperCase() === 'COMPANION' ? 'COMPANION' : 'CUSTOMER',
        description: dto.description,
        evidenceUrls: dto.evidenceUrls ?? [],
        status: 'REQUESTED',
        workflowStatus: 'OPEN',
      },
    });

    this.logger.log(
      `[Admin S2S Sync] Synced BookingDispute ${dispute.id} for booking ${booking.id}`,
    );
    return { success: true, disputeId: dispute.id, bookingId: booking.id };
  }

  async syncCustomer(dto: {
    id: string;
    name?: string;
    phone?: string;
    email?: string;
    city?: string;
    gender?: string;
    kycStatus?: string;
    accountStatus?: string;
  }) {
    if (!dto?.id || !dto?.phone?.trim()) {
      throw new BadRequestException('Customer id and phone are required for Admin sync.');
    }

    const city = await this.resolveActiveCity(undefined, dto.city, false);
    const existing = await this.prisma.customer.findUnique({ where: { id: dto.id } });

    const normalizedGender = ['MALE', 'FEMALE', 'NON_BINARY', 'OTHER'].includes(
      (dto.gender || '').toUpperCase(),
    )
      ? (dto.gender || '').toUpperCase()
      : 'UNSPECIFIED';
    const verificationStatus =
      dto.kycStatus === 'verified'
        ? UserVerificationStatus.VERIFIED
        : dto.kycStatus === 'rejected'
          ? UserVerificationStatus.REJECTED
          : UserVerificationStatus.PENDING;

    if (existing) {
      const updated = await this.prisma.customer.update({
        where: { id: existing.id },
        data: {
          name: dto.name?.trim() || existing.name,
          phone: dto.phone.trim(),
          ...(dto.email?.trim() ? { email: dto.email.trim() } : {}),
          ...(city ? { cityId: city.id } : {}),
          verificationStatus,
        },
      });
      return { success: true, customerId: updated.id };
    }

    const fallbackCity = city || (await this.prisma.city.findFirst({ where: { active: true } }));
    if (!fallbackCity) {
      this.logger.warn('[Admin S2S Sync] Customer sync skipped: no active city in Admin DB.');
      return { success: false, message: 'No active city configured in Admin DB' };
    }

    const customerPhone = dto.phone.trim();
    await this.assertUniqueMirrorPhone('customer', customerPhone, dto.id, 'syncCustomer');
    const created = await this.prisma.customer.create({
      data: {
        id: dto.id,
        name: dto.name?.trim() || 'CoBuddy Member',
        phone: customerPhone,
        ...(dto.email?.trim() ? { email: dto.email.trim() } : {}),
        passwordHash: S2S_MANAGED_NO_LOGIN_HASH,
        status: 'ACTIVE',
        verificationStatus,
        gender: normalizedGender,
        cityId: fallbackCity.id,
      },
    });
    return { success: true, customerId: created.id };
  }

  async syncCompanion(dto: {
    id?: string;
    companionId?: string;
    name?: string;
    phone?: string;
    city?: string;
    accountStatus?: string;
    isOnline?: boolean;
    isAvailable?: boolean;
    presenceReason?: string | null;
    lastActiveAt?: string | null;
  }) {
    const companionId = (dto?.id || dto?.companionId || '').trim();
    if (!companionId) {
      throw new BadRequestException('Companion id is required for Admin sync.');
    }

    const existing = await this.prisma.companion.findUnique({ where: { id: companionId } });
    const city = await this.resolveActiveCity(undefined, dto.city, false);

    const hasPresenceFields =
      typeof dto.isOnline === 'boolean' ||
      typeof dto.isAvailable === 'boolean' ||
      dto.presenceReason !== undefined ||
      dto.lastActiveAt !== undefined;
    const incomingPresenceAt =
      parseValidTimestamp(dto.lastActiveAt) ?? (hasPresenceFields ? new Date() : null);

    if (existing) {
      const profileUpdate: Record<string, any> = {
        ...(dto.name?.trim() ? { name: dto.name.trim() } : {}),
        ...(dto.phone?.trim() ? { phone: dto.phone.trim() } : {}),
        ...(city ? { cityId: city.id } : {}),
      };

      let presenceSynced = false;
      let ignoredStale = false;
      if (hasPresenceFields && incomingPresenceAt) {
        const presenceData: Record<string, any> = {
          ...(typeof dto.isOnline === 'boolean' ? { isOnline: dto.isOnline } : {}),
          ...(typeof dto.isAvailable === 'boolean' ? { isAvailable: dto.isAvailable } : {}),
          ...(dto.presenceReason !== undefined
            ? { presenceReason: dto.presenceReason ?? null }
            : {}),
          lastActiveAt: incomingPresenceAt,
          presenceUpdatedAt: incomingPresenceAt,
        };
        if (typeof (this.prisma.companion as any).updateMany === 'function') {
          const res = await (this.prisma.companion as any).updateMany({
            where: {
              id: existing.id,
              OR: [{ presenceUpdatedAt: null }, { presenceUpdatedAt: { lte: incomingPresenceAt } }],
            },
            data: { ...profileUpdate, ...presenceData },
          });
          presenceSynced = Number(res?.count || 0) > 0;
          ignoredStale = !presenceSynced;
          if (ignoredStale && Object.keys(profileUpdate).length > 0) {
            await this.prisma.companion.update({
              where: { id: existing.id },
              data: profileUpdate,
            });
          }
        } else {
          await this.prisma.companion.update({
            where: { id: existing.id },
            data: { ...profileUpdate, ...presenceData },
          });
          presenceSynced = true;
        }
      } else if (Object.keys(profileUpdate).length > 0) {
        await this.prisma.companion.update({
          where: { id: existing.id },
          data: profileUpdate,
        });
      }

      const fresh = await this.prisma.companion.findUnique({ where: { id: existing.id } });
      return {
        success: true,
        companionId: existing.id,
        presenceSynced,
        ignoredStale,
        isOnline: (fresh as any)?.isOnline ?? false,
        isAvailable: (fresh as any)?.isAvailable ?? false,
        lastActiveAt: (fresh as any)?.lastActiveAt?.toISOString?.() ?? null,
        presenceReason: (fresh as any)?.presenceReason ?? null,
      };
    }

    if (!dto.phone?.trim()) {
      return {
        success: true,
        companionId,
        skippedMirror: true,
        presenceSynced: false,
        reason: 'Mirror record not yet created; presence event acknowledged.',
      };
    }
    const fallbackCity = city || (await this.prisma.city.findFirst({ where: { active: true } }));
    if (!fallbackCity) {
      return { success: false, message: 'No active city configured in Admin DB' };
    }

    const companionPhone = dto.phone.trim();
    await this.assertUniqueMirrorPhone('companion', companionPhone, companionId, 'syncCompanion');
    const created = await this.prisma.companion.create({
      data: {
        id: companionId,
        name: dto.name?.trim() || 'Companion',
        phone: companionPhone,
        passwordHash: S2S_MANAGED_NO_LOGIN_HASH,
        gender: 'UNSPECIFIED',
        status: 'ACTIVE',
        verificationStatus: UserVerificationStatus.PENDING,
        cityId: fallbackCity.id,
        ...(typeof dto.isOnline === 'boolean' ? { isOnline: dto.isOnline } : {}),
        ...(typeof dto.isAvailable === 'boolean' ? { isAvailable: dto.isAvailable } : {}),
        ...(dto.presenceReason !== undefined ? { presenceReason: dto.presenceReason ?? null } : {}),
        ...(incomingPresenceAt
          ? { lastActiveAt: incomingPresenceAt, presenceUpdatedAt: incomingPresenceAt }
          : {}),
      } as any,
    });
    return {
      success: true,
      companionId: created.id,
      presenceSynced: hasPresenceFields,
      isOnline: (created as any)?.isOnline ?? false,
      isAvailable: (created as any)?.isAvailable ?? false,
      lastActiveAt: (created as any)?.lastActiveAt?.toISOString?.() ?? null,
      presenceReason: (created as any)?.presenceReason ?? null,
    };
  }

  async syncLegalConsent(dto: SyncLegalConsentDto) {
    if (!dto?.userId?.trim()) {
      throw new BadRequestException('A valid userId is required for legal consent sync.');
    }
    const userType = dto.userType === 'COMPANION' ? 'COMPANION' : 'CUSTOMER';
    const published = await this.prisma.policyDocument.findMany({
      where: { publishStatus: 'PUBLISHED' },
      select: { id: true, docKey: true, version: true },
    });

    if (published.length === 0) {
      return {
        success: true,
        alreadyAccepted: false,
        savedCount: 0,
        policies: [],
        requestId: dto.requestId || null,
        message: 'No published policy documents configured in Admin DB.',
      };
    }

    const requested = Array.isArray(dto.policies) ? dto.policies.filter(Boolean) : [];
    const targetPolicies: Array<{ id: string; docKey: string; version: string }> = [];

    if (requested.length > 0) {
      for (const item of requested) {
        const match = published.find((p) => {
          if (item.policyId && item.version) {
            return p.id === item.policyId && p.version === item.version;
          }
          if (item.policyId) return p.id === item.policyId;
          if (item.docKey && item.version) {
            return p.docKey === item.docKey && p.version === item.version;
          }
          return false;
        });
        if (!match) {
          throw new ConflictException(
            `Policy ${item.docKey || item.policyId || 'document'} version ${item.version || 'unknown'} is not the currently published version.`,
          );
        }
        if (!targetPolicies.some((t) => t.id === match.id)) {
          targetPolicies.push(match);
        }
      }
    } else {
      targetPolicies.push(...published);
    }

    const ipAddress = (dto.ipAddress || 'unknown').trim().slice(0, 64);
    const documentIds = targetPolicies.map((p) => p.id);

    const existingConsents = await this.prisma.policyConsent.findMany({
      where: {
        userId: dto.userId,
        userType,
        documentId: { in: documentIds },
      },
      select: { documentId: true },
    });
    const existingSet = new Set(existingConsents.map((c) => c.documentId));
    const missing = targetPolicies.filter((p) => !existingSet.has(p.id));

    if (missing.length > 0) {
      await this.prisma.policyConsent.createMany({
        data: missing.map((p) => ({
          documentId: p.id,
          userId: dto.userId,
          userType,
          ipAddress,
        })),
        skipDuplicates: true,
      });

      await this.prisma.auditLog
        .create({
          data: {
            adminId: 'system-s2s',
            adminName: dto.userName?.trim() || `${userType} App`,
            action: `${userType}_LEGAL_CONSENT_ACCEPTED`,
            moduleAffected: 'policy-docs',
            resourceType: 'PolicyConsent',
            resourceId: dto.userId,
            ipAddress: ipAddress === 'unknown' ? null : ipAddress,
            userAgent: dto.userAgent?.slice(0, 255) || null,
            details: JSON.stringify({
              userType,
              userId: dto.userId,
              requestId: dto.requestId || null,
              idempotencyKey: dto.idempotencyKey || null,
              policies: missing.map((p) => ({
                policyId: p.id,
                docKey: p.docKey,
                version: p.version,
              })),
            }).slice(0, 5000),
          },
        })
        .catch(() => {});
    }

    return {
      success: true,
      alreadyAccepted: missing.length === 0,
      savedCount: missing.length,
      policies: targetPolicies.map((p) => ({
        policyId: p.id,
        docKey: p.docKey,
        version: p.version,
      })),
      requestId: dto.requestId || null,
    };
  }

  private assertLocationOwnership(
    booking: { customerId: string; companionId: string | null },
    userId?: string,
    userType?: 'COMPANION' | 'CUSTOMER' | 'SYSTEM',
  ) {
    if (!userId || !userType || userType === 'SYSTEM') return;
    if (userType === 'CUSTOMER' && booking.customerId !== userId) {
      throw new BadRequestException('Customer does not own this booking.');
    }
    if (userType === 'COMPANION' && booking.companionId && booking.companionId !== userId) {
      throw new BadRequestException('Companion does not own this booking.');
    }
  }

  async syncSessionLocation(dto: SyncSessionLocationDto) {
    if (
      !Number.isFinite(dto.latitude) ||
      Math.abs(dto.latitude) > 90 ||
      !Number.isFinite(dto.longitude) ||
      Math.abs(dto.longitude) > 180
    ) {
      throw new BadRequestException('GPS coordinates are out of valid bounds.');
    }
    const recordedAt = new Date(dto.timestamp);
    if (!Number.isFinite(recordedAt.getTime())) {
      throw new BadRequestException('A valid ISO location timestamp is required.');
    }

    const booking = await this.prisma.booking.findFirst({
      where: { OR: [{ id: dto.bookingId }, { bookingRef: dto.bookingId }] },
      select: {
        id: true,
        bookingRef: true,
        status: true,
        customerId: true,
        companionId: true,
      },
    });
    if (!booking) {
      throw new NotFoundException(`Booking ${dto.bookingId} not found.`);
    }

    this.assertLocationOwnership(booking, dto.userId, dto.userType);

    if (
      !(
        [
          BookingStatus.ARRIVING,
          BookingStatus.IN_PROGRESS,
          BookingStatus.EXTENDED,
        ] as BookingStatus[]
      ).includes(booking.status)
    ) {
      throw new ConflictException('Live location sharing is restricted to active bookings.');
    }

    if (!dto.consentGranted) {
      return this.stopSessionLocation({
        bookingId: booking.id,
        userId: dto.userId,
        userType: dto.userType,
        reason: 'consent_revoked',
      });
    }

    const latestEvent = await this.prisma.sessionAuditLog.findFirst({
      where: {
        bookingId: booking.id,
        eventType: { in: ['LIVE_LOCATION_PING', 'LIVE_LOCATION_STOPPED'] },
      },
      orderBy: [{ timestamp: 'desc' }, { id: 'desc' }],
    });

    if (
      latestEvent?.eventType === 'LIVE_LOCATION_PING' &&
      latestEvent.timestamp &&
      latestEvent.timestamp.getTime() >= recordedAt.getTime()
    ) {
      return {
        success: true,
        accepted: false,
        reason: 'stale_or_out_of_order_ping',
        bookingId: booking.id,
      };
    }

    await this.prisma.sessionAuditLog.create({
      data: {
        bookingId: booking.id,
        eventType: 'LIVE_LOCATION_PING',
        actorId: dto.userId,
        actorType: dto.userType,
        timestamp: recordedAt,
        details: {
          latitude: dto.latitude,
          longitude: dto.longitude,
          accuracy: dto.accuracy ?? null,
          provider: dto.provider ?? null,
          consentGranted: true,
          bookingRef: booking.bookingRef,
        },
      },
    });

    return {
      success: true,
      accepted: true,
      bookingId: booking.id,
      latitude: dto.latitude,
      longitude: dto.longitude,
      accuracy: dto.accuracy ?? null,
      recordedAt: recordedAt.toISOString(),
    };
  }

  async stopSessionLocation(dto: StopSessionLocationDto) {
    const booking = await this.prisma.booking.findFirst({
      where: { OR: [{ id: dto.bookingId }, { bookingRef: dto.bookingId }] },
      select: {
        id: true,
        bookingRef: true,
        customerId: true,
        companionId: true,
      },
    });
    if (!booking) {
      throw new NotFoundException(`Booking ${dto.bookingId} not found.`);
    }

    this.assertLocationOwnership(booking, dto.userId, dto.userType);

    const stoppedAt = new Date();
    await this.prisma.sessionAuditLog.create({
      data: {
        bookingId: booking.id,
        eventType: 'LIVE_LOCATION_STOPPED',
        actorId: dto.userId || null,
        actorType: dto.userType || 'SYSTEM',
        timestamp: stoppedAt,
        details: {
          consentGranted: false,
          reason: dto.reason || 'stopped_by_user',
          stoppedAt: stoppedAt.toISOString(),
        },
      },
    });

    return {
      success: true,
      stopped: true,
      bookingId: booking.id,
      stoppedAt: stoppedAt.toISOString(),
    };
  }

  async submitBanAppeal(dto: SyncAppealDto) {
    const trimmedReason = String(dto.reason || '').trim();
    if (trimmedReason.length < 5) {
      throw new BadRequestException(
        'Please provide a meaningful appeal reason (at least 5 characters).',
      );
    }
    const combinedReason = dto.details?.trim()
      ? `${trimmedReason}\n\nDetails: ${dto.details.trim()}`
      : trimmedReason;

    let ban = dto.banId
      ? await this.prisma.userBan.findFirst({
          where: { id: dto.banId, userId: dto.userId, userType: dto.userType },
        })
      : await this.prisma.userBan.findFirst({
          where: { userId: dto.userId, userType: dto.userType, liftedAt: null },
          orderBy: { startsAt: 'desc' },
        });

    if (!ban) {
      const account =
        dto.userType === 'CUSTOMER'
          ? await this.prisma.customer.findUnique({
              where: { id: dto.userId },
              select: { id: true, status: true },
            })
          : await this.prisma.companion.findUnique({
              where: { id: dto.userId },
              select: { id: true, status: true },
            });

      if (!account)
        throw new NotFoundException('Account not synchronized for reactivation review.');
      if (account.status === 'ACTIVE') {
        throw new BadRequestException(
          'Account is currently active and not eligible for a reactivation appeal.',
        );
      }

      ban = await this.prisma.userBan.create({
        data: {
          userId: dto.userId,
          userType: dto.userType,
          reason: 'Account suspended or deactivated pending review',
          duration: 'PERMANENT',
          bannedById: 'system',
        },
      });
    }

    const existingPending = await this.prisma.userBanAppeal.findFirst({
      where: {
        banId: ban.id,
        status: { in: ['OPEN', 'REVIEWING'] },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (existingPending) {
      throw new ConflictException({
        statusCode: 409,
        code: 'APPEAL_ALREADY_PENDING',
        message: 'A reactivation appeal is already pending review.',
        appealId: existingPending.id,
        referenceCode: `APP-${existingPending.id.slice(0, 8).toUpperCase()}`,
        status: existingPending.status,
      });
    }

    const appeal = await this.prisma.userBanAppeal.create({
      data: {
        banId: ban.id,
        appealReason: combinedReason,
        status: 'OPEN',
      },
    });

    return {
      success: true,
      appealId: appeal.id,
      banId: ban.id,
      referenceCode: `APP-${appeal.id.slice(0, 8).toUpperCase()}`,
      status: appeal.status,
      createdAt: appeal.createdAt.toISOString(),
      message: 'Appeal submitted and queued for moderator review.',
    };
  }

  async getAccountModerationState(userTypeRaw: string, userId: string) {
    const userType = userTypeRaw.toUpperCase() === 'COMPANION' ? 'COMPANION' : 'CUSTOMER';
    const [latestBan, latestReport] = await Promise.all([
      this.prisma.userBan.findFirst({
        where: { userId, userType },
        orderBy: [{ startsAt: 'desc' }, { createdAt: 'desc' }],
      }),
      this.prisma.userReport.findFirst({
        where: {
          reportedUserId: userId,
          reportedUserType: userType,
          status: { in: ['INVESTIGATING', 'RESOLVED', 'ESCALATED'] },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const latestAppeal = latestBan
      ? await this.prisma.userBanAppeal.findFirst({
          where: { banId: latestBan.id },
          orderBy: { createdAt: 'desc' },
        })
      : null;

    const isBanned = Boolean(latestBan && !latestBan.liftedAt);
    const reportNotes =
      latestReport?.notes &&
      typeof latestReport.notes === 'object' &&
      !Array.isArray(latestReport.notes)
        ? (latestReport.notes as Record<string, any>)
        : {};

    return {
      userId,
      userType,
      isBanned,
      activeBan: latestBan
        ? {
            id: latestBan.id,
            reason: latestBan.reason,
            duration: latestBan.duration,
            startsAt: latestBan.startsAt.toISOString(),
            endsAt: latestBan.endsAt ? latestBan.endsAt.toISOString() : null,
            liftedAt: latestBan.liftedAt ? latestBan.liftedAt.toISOString() : null,
            liftReason: latestBan.liftReason || null,
          }
        : null,
      latestAppeal: latestAppeal
        ? {
            id: latestAppeal.id,
            referenceCode: `APP-${latestAppeal.id.slice(0, 8).toUpperCase()}`,
            status: latestAppeal.status,
            appealReason: latestAppeal.appealReason,
            reviewNote: latestAppeal.reviewNote || null,
            createdAt: latestAppeal.createdAt.toISOString(),
            reviewedAt: latestAppeal.reviewedAt ? latestAppeal.reviewedAt.toISOString() : null,
          }
        : null,
      policyViolation: latestReport
        ? {
            id: latestReport.id,
            referenceCode: latestReport.reportRef,
            category: latestReport.categoryCode,
            description: latestReport.description,
            issuedAt: latestReport.createdAt.toISOString(),
            acknowledged: Boolean(reportNotes.acknowledgedByUserAt),
            acknowledgedAt: reportNotes.acknowledgedByUserAt || null,
          }
        : null,
    };
  }

  async acknowledgePolicyViolation(dto: AcknowledgeViolationDto) {
    const report = await this.prisma.userReport.findFirst({
      where: {
        id: dto.violationId,
        reportedUserId: dto.userId,
        reportedUserType: dto.userType,
      },
    });
    if (!report) {
      throw new NotFoundException('Assigned policy violation notice was not found.');
    }

    const acknowledgedAt = new Date().toISOString();
    const existingNotes =
      report.notes && typeof report.notes === 'object' && !Array.isArray(report.notes)
        ? (report.notes as Record<string, any>)
        : {};

    await this.prisma.userReport.update({
      where: { id: report.id },
      data: {
        notes: {
          ...existingNotes,
          acknowledgedByUserAt: acknowledgedAt,
        },
      },
    });

    return {
      success: true,
      violationId: report.id,
      acknowledgedAt,
    };
  }

  async syncProfileChangeRequest(dto: SyncProfileChangeRequestDto) {
    let resolvedCityId: string | null;
    if (dto.applicantType === 'CUSTOMER') {
      const cust = await this.prisma.customer
        .findUnique({ where: { id: dto.applicantId }, select: { cityId: true } })
        .catch(() => null);
      resolvedCityId = cust?.cityId ?? null;
    } else {
      const comp = await this.prisma.companion
        .findUnique({ where: { id: dto.applicantId }, select: { cityId: true } })
        .catch(() => null);
      resolvedCityId = comp?.cityId ?? null;
    }

    const existing = await this.prisma.profileChangeRequest.findUnique({
      where: { id: dto.id },
    });
    // Never allow a stale retry/sync to reopen an already decided request.
    if (existing && existing.status !== 'PENDING_REVIEW') {
      return { success: true, ignoredStale: true, status: existing.status, id: existing.id };
    }

    const requestedStatus = dto.status || 'PENDING_REVIEW';
    const createdAt = dto.createdAt ? new Date(dto.createdAt) : new Date();
    const record = await this.prisma.profileChangeRequest.upsert({
      where: { id: dto.id },
      create: {
        id: dto.id,
        applicantType: dto.applicantType,
        applicantId: dto.applicantId,
        applicantName: dto.applicantName || null,
        applicantPhone: dto.applicantPhone || null,
        cityId: resolvedCityId,
        cityName: dto.cityName || null,
        requestedFields: dto.requestedFields as Prisma.InputJsonValue,
        previousSnapshot: dto.previousSnapshot as Prisma.InputJsonValue,
        reason: dto.reason || null,
        status: requestedStatus,
        faceMatchStatus: dto.faceMatchStatus || null,
        createdAt: Number.isFinite(createdAt.getTime()) ? createdAt : new Date(),
        auditLog: [
          {
            action: 'SYNCED_FROM_APP',
            actor: dto.applicantType,
            timestamp: new Date().toISOString(),
            notes: dto.reason || 'Submitted for authorized review',
          },
        ],
      },
      update: {
        applicantName: dto.applicantName || existing?.applicantName || null,
        applicantPhone: dto.applicantPhone || existing?.applicantPhone || null,
        cityId: resolvedCityId ?? existing?.cityId ?? null,
        cityName: dto.cityName || existing?.cityName || null,
        requestedFields: dto.requestedFields as Prisma.InputJsonValue,
        previousSnapshot: dto.previousSnapshot as Prisma.InputJsonValue,
        reason: dto.reason ?? existing?.reason ?? null,
        faceMatchStatus: dto.faceMatchStatus ?? existing?.faceMatchStatus ?? null,
      },
    });
    return { success: true, id: record.id, status: record.status };
  }
}
