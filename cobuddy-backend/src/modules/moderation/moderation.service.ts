import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
  ServiceUnavailableException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.module';
import { ReviewModerationStatus, AppealStatus, BanDuration } from '@prisma/client';
import { AuthStaffPayload } from '@/common/decorators/current-user.decorator';
import {
  ListReportsDto,
  AssignReportDto,
  UpdateReportStatusDto,
  BanUserFromReportDto,
  IssueWarningDto,
} from './dto/reports.dto';
import { CreateBanDto, LiftBanDto, ListBansDto } from './dto/bans.dto';
import { ListFlaggedChatsDto, DecideFlaggedChatDto } from './dto/flagged-chats.dto';
import { ListRiskScoresDto, UpdateRiskConfigDto } from './dto/risk-scoring.dto';
import { ListReviewsDto, RemoveReviewDto } from './dto/reviews.dto';
import { ListAppealsDto, UpdateAppealStatusDto, AddAppealNoteDto } from './dto/appeals.dto';
import { UpdateChatSettingsDto } from './dto/chat-settings.dto';
import { addDuration } from '@/lib/date-util';
import { cityWhere, scopedCities } from '@/common/auth/city-scope';

const CHAT_SETTINGS_PREFIX = 'chat_settings.';
const RISK_CONFIG_PREFIX = 'risk_config.';

@Injectable()
export class ModerationService {
  private readonly logger = new Logger(ModerationService.name);

  constructor(private prisma: PrismaService) {}

  private async ownerScope(user: AuthStaffPayload) {
    const cities = scopedCities(user);
    if (cities === undefined) return {};
    const [customers, companions] = await Promise.all([
      this.prisma.customer.findMany({ where: cityWhere(user), select: { id: true } }),
      this.prisma.companion.findMany({ where: cityWhere(user), select: { id: true } }),
    ]);
    return {
      OR: [
        { userType: 'CUSTOMER', userId: { in: customers.map(({ id }) => id) } },
        { userType: 'COMPANION', userId: { in: companions.map(({ id }) => id) } },
      ],
    };
  }

  private async reportScope(user: AuthStaffPayload) {
    const scope = await this.ownerScope(user);
    return scope.OR
      ? {
          OR: scope.OR.map(({ userType, userId }) => ({
            reportedUserType: userType,
            reportedUserId: userId,
          })),
        }
      : {};
  }

  private reviewScope(user: AuthStaffPayload) {
    return scopedCities(user) === undefined
      ? {}
      : { OR: [{ toCompanion: cityWhere(user) }, { toCustomer: cityWhere(user) }] };
  }

  private async appealScope(user: AuthStaffPayload) {
    if (scopedCities(user) === undefined) return {};
    const bans = await this.prisma.userBan.findMany({
      where: await this.ownerScope(user),
      select: { id: true },
    });
    return { banId: { in: bans.map(({ id }) => id) } };
  }

  async listReports(dto: ListReportsDto, user: AuthStaffPayload) {
    const { page, pageSize, status, category, assignedToId } = dto;
    const skip = (page - 1) * pageSize;
    const where: any = await this.reportScope(user);
    if (status) where.status = status;
    if (category) where.categoryCode = category;
    if (assignedToId) where.assignedToId = assignedToId;

    const [items, total] = await Promise.all([
      this.prisma.userReport.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: { assignedTo: { select: { id: true, name: true } } },
      }),
      this.prisma.userReport.count({ where }),
    ]);

    const customerIds = new Set<string>();
    const companionIds = new Set<string>();
    const reportedUserIds = new Set<string>();

    for (const item of items) {
      if (item.reporterType === 'CUSTOMER') customerIds.add(item.reporterId);
      else if (item.reporterType === 'COMPANION') companionIds.add(item.reporterId);

      if (item.reportedUserType === 'CUSTOMER') customerIds.add(item.reportedUserId);
      else if (item.reportedUserType === 'COMPANION') companionIds.add(item.reportedUserId);

      reportedUserIds.add(item.reportedUserId);
    }

    const [customers, companions, activeBans] = await Promise.all([
      this.prisma.customer.findMany({
        where: { id: { in: Array.from(customerIds) } },
        select: { id: true, name: true },
      }),
      this.prisma.companion.findMany({
        where: { id: { in: Array.from(companionIds) } },
        select: { id: true, name: true },
      }),
      this.prisma.userBan.findMany({
        where: {
          userId: { in: Array.from(reportedUserIds) },
          startsAt: { lte: new Date() },
          liftedAt: null,
          OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }],
        },
        select: { userId: true, userType: true, duration: true, reason: true },
      }),
    ]);

    const nameMap = new Map<string, string>();
    customers.forEach((c) => nameMap.set(c.id, c.name));
    companions.forEach((c) => nameMap.set(c.id, c.name));

    const banMap = new Map<string, any>();
    activeBans.forEach((b) => banMap.set(b.userType + b.userId, b));

    const enriched = items.map((item) => {
      let descReportedName = '';
      if (item.description && item.description.includes('Companion:')) {
        const match = item.description.match(/Companion:\s*([^\r\n]+)/);
        if (match && match[1]) descReportedName = match[1].trim();
      }

      const activeBan = banMap.get(item.reportedUserType + item.reportedUserId);
      const isBanned = Boolean(activeBan);

      return {
        ...item,
        reporterName:
          nameMap.get(item.reporterId) ||
          (item.reporterType === 'CUSTOMER' ? 'Customer' : 'Companion'),
        reportedUserName:
          nameMap.get(item.reportedUserId) ||
          descReportedName ||
          (item.reportedUserType === 'COMPANION' ? 'Companion' : 'Customer'),
        reportedUserBanStatus: isBanned ? 'BANNED' : 'ACTIVE',
        activeBan: activeBan || null,
      };
    });

    return {
      data: enriched,
      meta: {
        page,
        pageSize,
        totalItems: total,
        totalPages: Math.ceil(total / pageSize),
        hasNext: page < Math.ceil(total / pageSize),
        hasPrevious: page > 1,
      },
    };
  }

  async getReport(id: string, user: AuthStaffPayload) {
    const report = await this.prisma.userReport.findFirst({
      where: { id, ...(await this.reportScope(user)) },
      include: { assignedTo: { select: { id: true, name: true } } },
    });
    if (!report) throw new NotFoundException('Report not found');
    const now = new Date();
    const ban = await this.prisma.userBan.findFirst({
      where: {
        userId: report.reportedUserId,
        userType: report.reportedUserType,
        liftedAt: null,
        startsAt: { lte: now },
        OR: [{ endsAt: null }, { endsAt: { gt: now } }],
      },
      select: { id: true },
    });
    return { data: { ...report, reportedUserBanStatus: ban ? 'BANNED' : 'ACTIVE' } };
  }

  async assignReport(
    id: string,
    dto: AssignReportDto | null,
    user: AuthStaffPayload,
    assignSelf: boolean,
  ) {
    const report = await this.prisma.userReport.findFirst({
      where: { id, ...(await this.reportScope(user)) },
    });
    if (!report) throw new NotFoundException('Report not found');

    const staffId = assignSelf ? user.sub : dto?.staffId;
    if (!staffId) throw new BadRequestException('staffId is required unless using assign-me');

    if (staffId && !assignSelf) {
      const staff = await this.prisma.staffEmployee.findUnique({ where: { id: staffId } });
      if (!staff) throw new NotFoundException('Staff not found');
    }

    const updated = await this.prisma.userReport.update({
      where: { id },
      data: { assignedToId: staffId },
    });
    return { data: updated, message: 'Report assigned' };
  }

  async updateReportStatus(id: string, dto: UpdateReportStatusDto, user: AuthStaffPayload) {
    const report = await this.prisma.userReport.findFirst({
      where: { id, ...(await this.reportScope(user)) },
    });
    if (!report) throw new NotFoundException('Report not found');

    const existingNotes: any[] = Array.isArray(report.notes as any) ? (report.notes as any[]) : [];
    if (dto.note) {
      existingNotes.push({
        by: user.name,
        byId: user.sub,
        note: dto.note,
        at: new Date().toISOString(),
      });
    }

    const updated = await this.prisma.userReport.update({
      where: { id },
      data: { status: dto.status, notes: existingNotes as any },
    });
    return { data: updated, message: 'Report status updated' };
  }

  async banUserFromReport(id: string, dto: BanUserFromReportDto, user: AuthStaffPayload) {
    const report = await this.prisma.userReport.findFirst({
      where: { id, ...(await this.reportScope(user)) },
    });
    if (!report) throw new NotFoundException('Report not found');

    const durationEnum = dto.duration as unknown as BanDuration;
    let endsAt: Date | null = null;
    if (dto.duration === 'TEMPORARY_24H') endsAt = addDuration('24h');
    else if (dto.duration === 'TEMPORARY_7D') endsAt = addDuration('7d');
    else if (dto.duration === 'TEMPORARY_30D') endsAt = addDuration('30d');

    const ban = await this.prisma.userBan.create({
      data: {
        userId: report.reportedUserId,
        userType: report.reportedUserType,
        reason: dto.reason,
        reportId: id,
        duration: durationEnum,
        endsAt,
        bannedById: user.sub,
      },
    });

    const userUpdate: any = { status: 'BANNED' };
    const internalSecret = process.env.INTERNAL_SERVICE_SECRET || '';
    if (report.reportedUserType === 'CUSTOMER') {
      await this.prisma.customer.update({ where: { id: report.reportedUserId }, data: userUpdate });
      if (internalSecret) {
        const customerApiUrl = (
          process.env.CUSTOMER_API_URL || 'http://customer-backend:4002'
        ).replace(/\/+$/, '');
        fetch(
          `${customerApiUrl}/api/v1/internal/bookings/customers/${encodeURIComponent(report.reportedUserId)}/ban`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Internal-Service-Key': internalSecret,
            },
            body: JSON.stringify({ isBanned: true, reason: dto.reason }),
            signal: AbortSignal.timeout(12000),
          },
        ).catch(() => {});
      }
    } else if (report.reportedUserType === 'COMPANION') {
      await this.prisma.companion.update({
        where: { id: report.reportedUserId },
        data: userUpdate,
      });
      if (internalSecret) {
        const companionApiUrl = (
          process.env.COMPANION_API_URL || 'http://companion-backend:4001'
        ).replace(/\/+$/, '');
        fetch(
          `${companionApiUrl}/api/v1/internal/companions/${encodeURIComponent(report.reportedUserId)}/ban`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Internal-Service-Key': internalSecret,
            },
            body: JSON.stringify({ isBanned: true, reason: dto.reason }),
            signal: AbortSignal.timeout(12000),
          },
        ).catch(() => {});
      }
    }

    return { data: ban, message: 'User banned' };
  }

  async issueWarning(id: string, dto: IssueWarningDto, user: AuthStaffPayload) {
    const report = await this.prisma.userReport.findFirst({
      where: { id, ...(await this.reportScope(user)) },
    });
    if (!report) throw new NotFoundException('Report not found');

    const notif = await this.prisma.staffNotification.create({
      data: {
        staffId: report.assignedToId || user.sub,
        title: 'Warning Issued',
        body: dto.message,
        type: 'MODERATION_WARNING',
        relatedId: id,
        relatedType: 'UserReport',
      },
    });
    return { data: notif, message: 'Warning issued' };
  }

  async listBans(dto: ListBansDto, user: AuthStaffPayload) {
    const { page, pageSize, userId, userType } = dto;
    const skip = (page - 1) * pageSize;
    const where: any = await this.ownerScope(user);
    if (userId) where.userId = userId;
    if (userType) where.userType = userType;

    const [items, total] = await Promise.all([
      this.prisma.userBan.findMany({ where, skip, take: pageSize, orderBy: { startsAt: 'desc' } }),
      this.prisma.userBan.count({ where }),
    ]);

    const customerIds = items.filter((b) => b.userType === 'CUSTOMER').map((b) => b.userId);
    const companionIds = items.filter((b) => b.userType === 'COMPANION').map((b) => b.userId);
    const [customers, companions] = await Promise.all([
      this.prisma.customer.findMany({
        where: { id: { in: customerIds } },
        select: { id: true, name: true },
      }),
      this.prisma.companion.findMany({
        where: { id: { in: companionIds } },
        select: { id: true, name: true },
      }),
    ]);
    const nameMap = new Map<string, string>();
    customers.forEach((c) => nameMap.set(c.id, c.name));
    companions.forEach((c) => nameMap.set(c.id, c.name));

    const enriched = items.map((item) => ({
      ...item,
      userName:
        nameMap.get(item.userId) || (item.userType === 'COMPANION' ? 'Companion' : 'Customer'),
    }));

    return {
      data: enriched,
      meta: {
        page,
        pageSize,
        totalItems: total,
        totalPages: Math.ceil(total / pageSize),
        hasNext: page < Math.ceil(total / pageSize),
        hasPrevious: page > 1,
      },
    };
  }

  async createBan(dto: CreateBanDto, user: AuthStaffPayload) {
    if (scopedCities(user) !== undefined) {
      const query = { where: { id: dto.userId, ...cityWhere(user) }, select: { id: true } };
      const account =
        dto.userType === 'CUSTOMER'
          ? await this.prisma.customer.findFirst(query)
          : await this.prisma.companion.findFirst(query);
      if (!account) throw new NotFoundException('Account not found');
    }
    const durationEnum = dto.duration as unknown as BanDuration;
    let endsAt: Date | null = null;
    if (dto.duration === 'TEMPORARY_24H') endsAt = addDuration('24h');
    else if (dto.duration === 'TEMPORARY_7D') endsAt = addDuration('7d');
    else if (dto.duration === 'TEMPORARY_30D') endsAt = addDuration('30d');

    const ban = await this.prisma.userBan.create({
      data: {
        userId: dto.userId,
        userType: dto.userType,
        reason: dto.reason,
        reportId: dto.reportId,
        duration: durationEnum,
        endsAt,
        bannedById: user.sub,
      },
    });

    const userUpdate: any = { status: 'BANNED' };
    const internalSecret = process.env.INTERNAL_SERVICE_SECRET || '';
    if (dto.userType === 'CUSTOMER') {
      await this.prisma.customer
        .update({ where: { id: dto.userId }, data: userUpdate })
        .catch(() => {});
      if (internalSecret) {
        const customerApiUrl = (
          process.env.CUSTOMER_API_URL || 'http://customer-backend:4002'
        ).replace(/\/+$/, '');
        fetch(
          `${customerApiUrl}/api/v1/internal/bookings/customers/${encodeURIComponent(dto.userId)}/ban`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Internal-Service-Key': internalSecret,
            },
            body: JSON.stringify({ isBanned: true, reason: dto.reason }),
            signal: AbortSignal.timeout(12000),
          },
        ).catch(() => {});
      }
    } else if (dto.userType === 'COMPANION') {
      await this.prisma.companion
        .update({ where: { id: dto.userId }, data: userUpdate })
        .catch(() => {});
      if (internalSecret) {
        const companionApiUrl = (
          process.env.COMPANION_API_URL || 'http://companion-backend:4001'
        ).replace(/\/+$/, '');
        fetch(
          `${companionApiUrl}/api/v1/internal/companions/${encodeURIComponent(dto.userId)}/ban`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Internal-Service-Key': internalSecret,
            },
            body: JSON.stringify({ isBanned: true, reason: dto.reason }),
            signal: AbortSignal.timeout(12000),
          },
        ).catch(() => {});
      }
    }

    return { data: ban, message: 'Ban created' };
  }

  async liftBan(id: string, dto: LiftBanDto, user: AuthStaffPayload) {
    const ban = await this.prisma.userBan.findFirst({
      where: { id, ...(await this.ownerScope(user)) },
    });
    if (!ban) throw new NotFoundException('Ban not found');

    const updated = await this.prisma.userBan.update({
      where: { id },
      data: { liftedAt: new Date(), liftedById: user.sub, liftReason: dto.reason },
    });

    const userUpdate: any = { status: 'ACTIVE' };
    const internalSecret = process.env.INTERNAL_SERVICE_SECRET || '';
    if (ban.userType === 'CUSTOMER') {
      await this.prisma.customer
        .update({ where: { id: ban.userId }, data: userUpdate })
        .catch(() => {});
      if (internalSecret) {
        const customerApiUrl = (
          process.env.CUSTOMER_API_URL || 'http://customer-backend:4002'
        ).replace(/\/+$/, '');
        fetch(
          `${customerApiUrl}/api/v1/internal/bookings/customers/${encodeURIComponent(ban.userId)}/ban`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Internal-Service-Key': internalSecret,
            },
            body: JSON.stringify({ isBanned: false, reason: dto.reason }),
            signal: AbortSignal.timeout(12000),
          },
        ).catch(() => {});
      }
    } else if (ban.userType === 'COMPANION') {
      await this.prisma.companion
        .update({ where: { id: ban.userId }, data: userUpdate })
        .catch(() => {});
      if (internalSecret) {
        const companionApiUrl = (
          process.env.COMPANION_API_URL || 'http://companion-backend:4001'
        ).replace(/\/+$/, '');
        fetch(
          `${companionApiUrl}/api/v1/internal/companions/${encodeURIComponent(ban.userId)}/ban`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Internal-Service-Key': internalSecret,
            },
            body: JSON.stringify({ isBanned: false, reason: dto.reason }),
            signal: AbortSignal.timeout(12000),
          },
        ).catch(() => {});
      }
    }

    return { data: updated, message: 'Ban lifted' };
  }

  async getBanAppeals(banId: string, user: AuthStaffPayload) {
    const ban = await this.prisma.userBan.findFirst({
      where: { id: banId, ...(await this.ownerScope(user)) },
    });
    if (!ban) throw new NotFoundException('Ban not found');
    const appeals = await this.prisma.userBanAppeal.findMany({
      where: { banId },
      orderBy: { createdAt: 'desc' },
    });
    return { data: appeals };
  }

  async listFlaggedChats(dto: ListFlaggedChatsDto) {
    const customerApiUrl = (process.env.CUSTOMER_API_URL || 'http://customer-backend:4002').replace(
      /\/+$/,
      '',
    );
    const internalSecret = process.env.INTERNAL_SERVICE_SECRET;

    if (!internalSecret) {
      throw new ServiceUnavailableException(
        'Internal service secret not configured for chat inspection',
      );
    }

    try {
      const page = Number(dto.page || 1);
      const pageSize = Number(dto.pageSize || 20);
      const res = await fetch(
        `${customerApiUrl}/api/v1/internal/chat/admin/flagged?page=${page}&pageSize=${pageSize}`,
        {
          method: 'GET',
          headers: {
            'X-Internal-Service-Key': internalSecret,
          },
          signal: AbortSignal.timeout(12000),
        },
      );

      if (!res.ok) {
        throw new ServiceUnavailableException(`Customer backend returned error ${res.status}`);
      }

      const raw = await res.json();
      const rows = Array.isArray(raw?.data) ? raw.data : [];
      return {
        ...raw,
        data: rows.map((m: any) => ({
          id: m.id,
          conversationId: m.conversationId,
          senderId: m.conversation?.customerName || m.senderName || m.senderId || 'Customer',
          receiverId: m.conversation?.companionName || m.conversation?.companionId || 'Companion',
          reason: m.flagReason || m.text || 'Flagged for moderation',
          flaggedAt: m.flaggedAt || m.createdAt,
          createdAt: m.createdAt,
          status: m.isFlagged === false ? 'REVIEWED' : 'PENDING',
        })),
      };
    } catch (err: any) {
      this.logger.error(`Failed to list flagged chats: ${err.message}`);
      throw new ServiceUnavailableException('Flagged chat provider is unavailable');
    }
  }

  async getFlaggedChat(chatId: string) {
    const customerApiUrl = (process.env.CUSTOMER_API_URL || 'http://customer-backend:4002').replace(
      /\/+$/,
      '',
    );
    const internalSecret = process.env.INTERNAL_SERVICE_SECRET;

    if (!internalSecret) {
      throw new ServiceUnavailableException(
        'No decision was saved: internal service secret not configured',
      );
    }

    try {
      const res = await fetch(
        `${customerApiUrl}/api/v1/internal/chat/admin/conversations/${chatId}/transcript`,
        {
          method: 'GET',
          headers: {
            'X-Internal-Service-Key': internalSecret,
          },
          signal: AbortSignal.timeout(12000),
        },
      );

      if (!res.ok) {
        throw new NotFoundException(`Flagged chat transcript for ${chatId} not found`);
      }

      const body = await res.json();
      const payload = body?.data ?? body;
      const conv = payload?.conversation ?? {};
      const messages = Array.isArray(payload?.messages) ? payload.messages : [];
      const flaggedMsg = messages.find((m: any) => m.id === chatId || m.isFlagged);

      return {
        id: chatId,
        senderId: conv.customerName || conv.customerId || flaggedMsg?.senderId || 'Customer',
        receiverId: conv.companionName || conv.companionId || 'Companion',
        reason: flaggedMsg?.flagReason || 'Flagged conversation review',
        flaggedAt: flaggedMsg?.flaggedAt || flaggedMsg?.createdAt || conv.updatedAt,
        status: flaggedMsg?.isFlagged === false ? 'REVIEWED' : 'PENDING',
        transcript: messages.map((m: any) => ({
          id: m.id,
          senderId:
            m.senderName ||
            (m.senderType === 'customer'
              ? conv.customerName || 'Customer'
              : conv.companionName || 'Companion'),
          text: m.text,
          at: m.createdAt,
          flagged: Boolean(m.isFlagged),
        })),
      };
    } catch (err: any) {
      this.logger.error(`Failed to fetch flagged chat transcript: ${err.message}`);
      throw new NotFoundException(`Flagged chat ${chatId} could not be retrieved`);
    }
  }

  async decideFlaggedChat(chatId: string, dto: DecideFlaggedChatDto, user?: AuthStaffPayload) {
    const customerApiUrl = (process.env.CUSTOMER_API_URL || 'http://customer-backend:4002').replace(
      /\/+$/,
      '',
    );
    const internalSecret = process.env.INTERNAL_SERVICE_SECRET;

    if (!internalSecret) {
      throw new ServiceUnavailableException(
        'No decision was saved: internal service secret not configured',
      );
    }

    let backendResult: any = null;
    try {
      const res = await fetch(
        `${customerApiUrl}/api/v1/internal/chat/admin/messages/${chatId}/flag-decision`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Internal-Service-Key': internalSecret,
          },
          body: JSON.stringify({
            action: dto.action,
            note: dto.note,
            staffId: user?.sub || 'system',
            staffName: user?.name || 'Admin Moderator',
          }),
          signal: AbortSignal.timeout(12000),
        },
      );

      if (res.ok) {
        backendResult = await res.json();
      }
    } catch (err: any) {
      this.logger.warn(`Could not sync flag decision to customer backend: ${err.message}`);
    }

    // Persist real audit log in Admin database
    await this.prisma.auditLog
      .create({
        data: {
          adminId: user?.sub || 'admin',
          adminName: user?.name || 'Moderator',
          action: `FLAGGED_CHAT_${dto.action}`,
          moduleAffected: 'moderation',
          details: `Decided flagged message ${chatId}: action=${dto.action}, note=${dto.note || 'None'}`,
          resourceType: 'FLAGGED_CHAT',
          resourceId: chatId,
          newValues: { action: dto.action, note: dto.note },
        },
      })
      .catch((err) => {
        this.logger.warn(`Failed to write audit log for flagged chat decision: ${err.message}`);
      });

    return {
      chatId,
      decision: dto.action,
      note: dto.note,
      success: true,
      message: backendResult?.message || 'Decision recorded and persisted',
    };
  }

  private async getAppConfig(prefix: string): Promise<Record<string, any>> {
    const rows = await this.prisma.appConfig.findMany({
      where: { configKey: { startsWith: prefix } },
    });
    const result: Record<string, any> = {};
    rows.forEach((r) => {
      const key = r.configKey.slice(prefix.length);
      result[key] = r.value;
    });
    return result;
  }

  private async setAppConfig(prefix: string, values: Record<string, any>) {
    const entries = Object.entries(values);
    for (const [k, v] of entries) {
      const fullKey = `${prefix}${k}`;
      await this.prisma.appConfig.upsert({
        where: { configKey: fullKey },
        update: { value: v as any, description: `Moderation setting: ${k}` },
        create: { configKey: fullKey, value: v as any, description: `Moderation setting: ${k}` },
      });
    }
  }

  async getChatSettings() {
    const settings = await this.getAppConfig(CHAT_SETTINGS_PREFIX);
    const defaults = {
      enableProfanityFilter: true,
      profanitySeverityThreshold: 70,
      enableLinkWhitelist: true,
      enableAutoFlagging: true,
      maxMessageLength: 2000,
      allowedMediaTypes: 'image/*,video/*',
    };
    return { data: { ...defaults, ...settings } };
  }

  async updateChatSettings(dto: UpdateChatSettingsDto) {
    await this.setAppConfig(CHAT_SETTINGS_PREFIX, dto as Record<string, any>);
    return this.getChatSettings().then((r) => ({ ...r, message: 'Chat settings updated' }));
  }

  async listRiskScores(dto: ListRiskScoresDto, user: AuthStaffPayload) {
    const { page, pageSize, userType } = dto;
    const skip = (page - 1) * pageSize;

    const whereFlag: any = await this.ownerScope(user);
    if (userType) whereFlag.userType = userType;

    const flags = await this.prisma.fraudFlag.findMany({
      where: whereFlag,
      skip,
      take: pageSize,
      orderBy: { riskScore: 'desc' },
    });

    const total = await this.prisma.fraudFlag.count({ where: whereFlag });
    return {
      data: flags,
      meta: {
        page,
        pageSize,
        totalItems: total,
        totalPages: Math.ceil(total / pageSize),
        hasNext: page < Math.ceil(total / pageSize),
        hasPrevious: page > 1,
      },
    };
  }

  async reclassifyRiskScore(
    userId: string,
    riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL',
    user: AuthStaffPayload,
  ) {
    const scoreByLevel = { LOW: 20, MEDIUM: 45, HIGH: 65, CRITICAL: 85 };
    const result = await this.prisma.fraudFlag.updateMany({
      where: { userId, ...(await this.ownerScope(user)) },
      data: { riskScore: scoreByLevel[riskLevel] },
    });
    if (result.count === 0) throw new NotFoundException('No risk flags found for user');
    return {
      data: { userId, riskLevel, updatedFlags: result.count },
      message: 'Risk score reclassified',
    };
  }

  async getRiskScoreBreakdown(userId: string, user: AuthStaffPayload) {
    const flags = await this.prisma.fraudFlag.findMany({
      where: { userId, ...(await this.ownerScope(user)) },
      orderBy: { createdAt: 'desc' },
    });

    const categories = flags.reduce(
      (acc: Record<string, { count: number; totalRisk: number }>, f) => {
        if (!acc[f.category]) acc[f.category] = { count: 0, totalRisk: 0 };
        acc[f.category].count++;
        acc[f.category].totalRisk += f.riskScore;
        return acc;
      },
      {},
    );

    const total = flags.reduce((s, f) => s + f.riskScore, 0);
    const avg = flags.length ? total / flags.length : 0;

    let userInfo: any = null;
    const customer = await this.prisma.customer.findFirst({
      where: { id: userId, ...cityWhere(user) },
      select: { id: true, name: true, status: true, flagsCount: true },
    });
    if (customer) userInfo = { ...customer, userType: 'CUSTOMER' };
    if (!userInfo) {
      const companion = await this.prisma.companion.findFirst({
        where: { id: userId, ...cityWhere(user) },
        select: { id: true, name: true, status: true, trustScore: true },
      });
      if (companion) userInfo = { ...companion, userType: 'COMPANION' };
    }

    if (!userInfo && scopedCities(user) !== undefined)
      throw new NotFoundException('Account not found');
    return {
      data: {
        user: userInfo,
        overallRisk: avg,
        flagsCount: flags.length,
        flags,
        breakdown: categories,
      },
    };
  }

  async getRiskConfig() {
    const config = await this.getAppConfig(RISK_CONFIG_PREFIX);
    const defaults = {
      minRiskScoreForReview: 50,
      autoSuspendThreshold: 80,
      enableAutoFlags: true,
      categoryWeights: {
        payment_fraud: 1.5,
        identity_theft: 2.0,
        abuse: 1.2,
        policy_violation: 1.0,
      },
    };
    return { data: { ...defaults, ...config } };
  }

  async updateRiskConfig(dto: UpdateRiskConfigDto) {
    await this.setAppConfig(RISK_CONFIG_PREFIX, dto as Record<string, any>);
    return this.getRiskConfig().then((r) => ({ ...r, message: 'Risk scoring config updated' }));
  }

  async listReviews(dto: ListReviewsDto, user: AuthStaffPayload) {
    const { page, pageSize, status, rating, tagCodes } = dto;
    const skip = (page - 1) * pageSize;
    const where: any = this.reviewScope(user);
    if (status) where.moderationStatus = status;
    if (rating) where.rating = rating;
    if (tagCodes && tagCodes.length) where.tagCodes = { hasEvery: tagCodes };

    const [items, total] = await Promise.all([
      this.prisma.review.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          byCustomer: { select: { id: true, name: true } },
          toCompanion: { select: { id: true, name: true } },
        },
      }),
      this.prisma.review.count({ where }),
    ]);
    return {
      data: items,
      meta: {
        page,
        pageSize,
        totalItems: total,
        totalPages: Math.ceil(total / pageSize),
        hasNext: page < Math.ceil(total / pageSize),
        hasPrevious: page > 1,
      },
    };
  }

  async approveReview(id: string, user: AuthStaffPayload) {
    const review = await this.prisma.review.findFirst({ where: { id, ...this.reviewScope(user) } });
    if (!review) throw new NotFoundException('Review not found');
    if (review.moderationStatus === 'REMOVED' || review.moderationStatus === 'APPROVED')
      throw new ConflictException('Review already moderated. Refresh the queue.');

    const updated = await this.prisma.review
      .update({
        where: { id, ...this.reviewScope(user), moderationStatus: review.moderationStatus },
        data: { moderationStatus: ReviewModerationStatus.APPROVED, moderatedById: user.sub },
      })
      .catch((error: unknown) => {
        if (error && typeof error === 'object' && 'code' in error && error.code === 'P2025')
          throw new ConflictException('Review changed. Refresh the queue.');
        throw error;
      });
    return { data: updated, message: 'Review approved' };
  }

  async removeReview(id: string, dto: RemoveReviewDto, user: AuthStaffPayload) {
    const review = await this.prisma.review.findFirst({ where: { id, ...this.reviewScope(user) } });
    if (!review) throw new NotFoundException('Review not found');
    if (review.moderationStatus === 'REMOVED')
      throw new ConflictException('Review already moderated. Refresh the queue.');
    if (!dto.reason.trim()) throw new BadRequestException('Removal reason is required.');
    const updated = await this.prisma.review
      .update({
        where: { id, ...this.reviewScope(user), moderationStatus: review.moderationStatus },
        data: {
          moderationStatus: ReviewModerationStatus.REMOVED,
          moderationNote: dto.reason.trim(),
          moderatedById: user.sub,
        },
      })
      .catch((error: unknown) => {
        if (error && typeof error === 'object' && 'code' in error && error.code === 'P2025')
          throw new ConflictException('Review changed. Refresh the queue.');
        throw error;
      });
    return { data: updated, message: 'Review removed' };
  }

  async flagReview(id: string, user: AuthStaffPayload) {
    const review = await this.prisma.review.findFirst({ where: { id, ...this.reviewScope(user) } });
    if (!review) throw new NotFoundException('Review not found');
    if (review.moderationStatus === 'REMOVED' || review.moderationStatus === 'FLAGGED')
      throw new ConflictException('Review already moderated. Refresh the queue.');

    const updated = await this.prisma.review
      .update({
        where: { id, ...this.reviewScope(user), moderationStatus: review.moderationStatus },
        data: { moderationStatus: ReviewModerationStatus.FLAGGED, moderatedById: user.sub },
      })
      .catch((error: unknown) => {
        if (error && typeof error === 'object' && 'code' in error && error.code === 'P2025')
          throw new ConflictException('Review changed. Refresh the queue.');
        throw error;
      });
    return { data: updated, message: 'Review flagged' };
  }

  async listAppeals(dto: ListAppealsDto, user: AuthStaffPayload) {
    const { page, pageSize, status } = dto;
    const skip = (page - 1) * pageSize;
    const where: any = await this.appealScope(user);
    if (status) where.status = status;

    const [items, total] = await Promise.all([
      this.prisma.userBanAppeal.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.userBanAppeal.count({ where }),
    ]);
    const bans = await this.prisma.userBan.findMany({
      where: { id: { in: items.map((item) => item.banId) }, ...(await this.ownerScope(user)) },
      select: { id: true, reason: true, userId: true, userType: true, liftedAt: true },
    });
    const byId = new Map(bans.map((b) => [b.id, b]));
    return {
      data: items.map((item) => ({ ...item, ban: byId.get(item.banId) ?? null })),
      meta: {
        page,
        pageSize,
        totalItems: total,
        totalPages: Math.ceil(total / pageSize),
        hasNext: page < Math.ceil(total / pageSize),
        hasPrevious: page > 1,
      },
    };
  }

  async getAppeal(id: string, user: AuthStaffPayload) {
    const appeal = await this.prisma.userBanAppeal.findFirst({
      where: { id, ...(await this.appealScope(user)) },
    });
    if (!appeal) throw new NotFoundException('Appeal not found');
    const ban = await this.prisma.userBan.findUnique({ where: { id: appeal.banId } });
    return { data: { ...appeal, ban } };
  }

  async updateAppealStatus(id: string, dto: UpdateAppealStatusDto, user: AuthStaffPayload) {
    const appeal = await this.prisma.userBanAppeal.findFirst({
      where: { id, ...(await this.appealScope(user)) },
    });
    if (!appeal) throw new NotFoundException('Appeal not found');
    if (appeal.status !== 'OPEN' && appeal.status !== 'REVIEWING')
      throw new ConflictException('This appeal was already decided.');
    if (dto.status === 'APPROVED' && !dto.reviewNote?.trim())
      throw new BadRequestException('Explain why the ban should be lifted.');

    const { updated, liftedBan } = await this.prisma.$transaction(async (tx: any) => {
      const result = await tx.userBanAppeal.update({
        where: { id, status: appeal.status },
        data: {
          status: dto.status,
          reviewerId: user.sub,
          reviewNote: dto.reviewNote,
          reviewedAt: new Date(),
        },
      });

      let banRecord: any = null;
      if (dto.status === AppealStatus.APPROVED) {
        await tx.userBan.update({
          where: { id: appeal.banId, liftedAt: null },
          data: {
            liftedAt: new Date(),
            liftedById: user.sub,
            liftReason: `Appeal approved: ${dto.reviewNote || 'No note'}`,
          },
        });

        banRecord = await tx.userBan.findUnique({ where: { id: appeal.banId } });
        if (!banRecord) throw new NotFoundException('Ban not found');
        const now = new Date();
        const otherBan = await tx.userBan.findFirst({
          where: {
            id: { not: appeal.banId },
            userId: banRecord.userId,
            userType: banRecord.userType,
            liftedAt: null,
            startsAt: { lte: now },
            OR: [{ endsAt: null }, { endsAt: { gt: now } }],
          },
        });
        if (otherBan)
          throw new ConflictException(
            'Another active ban exists. Review all restrictions before lifting.',
          );
        const change = {
          where: {
            id: banRecord.userId,
            status: banRecord.bannedById === 'system' ? { in: ['BANNED', 'SUSPENDED'] } : 'BANNED',
          },
          data: { status: 'ACTIVE' },
        };
        if (banRecord.userType === 'CUSTOMER') await tx.customer.update(change);
        else if (banRecord.userType === 'COMPANION') await tx.companion.update(change);
        else throw new BadRequestException('Unsupported account type');
      }

      return { updated: result, liftedBan: banRecord };
    });

    let downstreamSynced = false;
    const internalSecret = process.env.INTERNAL_SERVICE_SECRET || '';
    if (dto.status === AppealStatus.APPROVED && liftedBan && internalSecret) {
      const liftNote = dto.reviewNote || 'Your appeal was approved by Trust & Safety.';
      if (liftedBan.userType === 'CUSTOMER') {
        const customerApiUrl = (
          process.env.CUSTOMER_API_URL || 'http://customer-backend:4002'
        ).replace(/\/+$/, '');
        downstreamSynced = await fetch(
          `${customerApiUrl}/api/v1/internal/bookings/customers/${encodeURIComponent(liftedBan.userId)}/ban`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Internal-Service-Key': internalSecret,
            },
            body: JSON.stringify({ isBanned: false, reason: liftNote }),
            signal: AbortSignal.timeout(12000),
          },
        )
          .then((res) => res.ok)
          .catch(() => false);
      } else if (liftedBan.userType === 'COMPANION') {
        const companionApiUrl = (
          process.env.COMPANION_API_URL || 'http://companion-backend:4001'
        ).replace(/\/+$/, '');
        downstreamSynced = await fetch(
          `${companionApiUrl}/api/v1/internal/companions/${encodeURIComponent(liftedBan.userId)}/ban`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Internal-Service-Key': internalSecret,
            },
            body: JSON.stringify({ isBanned: false, reason: liftNote }),
            signal: AbortSignal.timeout(12000),
          },
        )
          .then((res) => res.ok)
          .catch(() => false);
      }
    }

    return { data: updated, meta: { downstreamSynced }, message: 'Appeal status updated' };
  }

  async addAppealNote(id: string, dto: AddAppealNoteDto, user: AuthStaffPayload) {
    const appeal = await this.prisma.userBanAppeal.findFirst({
      where: { id, ...(await this.appealScope(user)) },
    });
    if (!appeal) throw new NotFoundException('Appeal not found');

    const existing = appeal.reviewNote
      ? `${appeal.reviewNote}\n\n[${user.name} ${new Date().toISOString()}]: ${dto.note}`
      : `[${user.name} ${new Date().toISOString()}]: ${dto.note}`;

    const updated = await this.prisma.userBanAppeal.update({
      where: { id },
      data: { reviewNote: existing },
    });
    return { data: updated, message: 'Note added to appeal' };
  }
}
