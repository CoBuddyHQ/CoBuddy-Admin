import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  Optional,
  Logger,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '@/prisma/prisma.module';
import { AdminOutboxService } from '@/modules/internal-sync/admin-outbox.service';
import { CustomerQueryDto } from './dto/customer-query.dto';
import { UpdateCustomerStatusDto } from './dto/update-status.dto';
import { UpdateCustomerVerificationDto } from './dto/update-verification.dto';
import { AdjustWalletDto } from './dto/adjust-wallet.dto';
import { PaginationQueryDto } from '@/common/dto/pagination.dto';
import { applyCityScope } from '@/common/guards/city-scope.guard';
import { Prisma } from '@prisma/client';
import { AuthStaffPayload } from '@/common/decorators/current-user.decorator';
import { CUSTOMER_PUBLIC_SELECT } from '@/common/public-selects';

@Injectable()
export class CustomersService {
  private readonly logger = new Logger(CustomersService.name);

  constructor(
    private prisma: PrismaService,
    @Optional() private readonly outbox?: AdminOutboxService,
  ) {}

  async findAll(q: CustomerQueryDto, req: any) {
    let where: Prisma.CustomerWhereInput = {};
    if (q.status) where.status = q.status;
    if (q.verificationStatus) where.verificationStatus = q.verificationStatus;
    if (q.cityId) where.cityId = q.cityId;
    if (q.search) {
      where.OR = [
        { name: { contains: q.search, mode: 'insensitive' } },
        { phone: { contains: q.search } },
        { email: { contains: q.search, mode: 'insensitive' } },
        { id: { contains: q.search, mode: 'insensitive' } },
      ];
    }
    where = applyCityScope(where, req);

    const [totalItems, list] = await this.prisma.$transaction([
      this.prisma.customer.count({ where }),
      this.prisma.customer.findMany({
        where,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: {
          ...CUSTOMER_PUBLIC_SELECT,
          city: { select: { id: true, name: true } },
        },
      }),
    ]);
    const totalPages = Math.ceil(totalItems / q.pageSize);
    return {
      data: list,
      meta: {
        page: q.page,
        pageSize: q.pageSize,
        totalItems,
        totalPages,
        hasNext: q.page < totalPages,
        hasPrevious: q.page > 1,
      },
    };
  }

  async findOne(id: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      select: {
        ...CUSTOMER_PUBLIC_SELECT,
        city: { select: { id: true, name: true } },
        wallet: true,
      },
    });
    if (!customer) throw new NotFoundException('Customer not found');
    return { data: customer };
  }

  async updateStatus(id: string, dto: UpdateCustomerStatusDto) {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    if (!customer) throw new NotFoundException('Customer not found');

    const isBanned = dto.status === 'SUSPENDED' || dto.status === 'BANNED';
    const customerApiUrl = (process.env.CUSTOMER_API_URL || '').trim().replace(/\/+$/, '');
    const idempotencyKey = `customer-status:${id}:${dto.status}:${randomUUID()}`;
    const targetUrl = `${customerApiUrl || 'http://unconfigured-customer-backend'}/api/v1/internal/bookings/customers/${encodeURIComponent(id)}/ban`;
    const outboxInput = {
      eventType: 'CUSTOMER_STATUS_UPDATE',
      resourceType: 'CUSTOMER' as const,
      resourceId: id,
      targetService: 'customer-backend' as const,
      targetUrl,
      idempotencyKey,
      payload: {
        isBanned,
        status: dto.status,
        reason: `Account status updated to ${dto.status} by Admin`,
        phone: customer.phone,
      },
    };

    let updated: any;
    let outboxId: string | null = null;
    if (typeof this.prisma.$transaction === 'function' && this.outbox) {
      const txResult = await this.prisma.$transaction(async (tx) => {
        const record = await tx.customer.update({
          where: { id },
          data: { status: dto.status },
          select: CUSTOMER_PUBLIC_SELECT,
        });
        const entry = await this.outbox!.enqueueInTx(tx, outboxInput);
        return { record, entry };
      });
      updated = txResult.record;
      outboxId = txResult.entry?.id ?? null;
    } else {
      updated = await this.prisma.customer.update({
        where: { id },
        data: { status: dto.status },
        select: CUSTOMER_PUBLIC_SELECT,
      });
    }

    let syncStatus: 'SYNCED' | 'PENDING' | 'FAILED' | 'BLOCKED' = 'BLOCKED';
    let syncError: string | null = null;
    if (!customerApiUrl) {
      syncError = 'CUSTOMER_API_URL is not configured on Admin backend.';
      this.logger.warn(`Customer ${id} status sync blocked: ${syncError}`);
      if (outboxId && (this.prisma as any)?.adminSyncOutbox?.update) {
        await this.prisma.adminSyncOutbox.update({
          where: { id: outboxId },
          data: { status: 'BLOCKED', lastError: syncError },
        });
      }
    } else if (outboxId && this.outbox) {
      const dispatch = await this.outbox.dispatchById(outboxId);
      syncStatus = dispatch.syncStatus;
      syncError = dispatch.syncError;
    } else if (this.outbox) {
      const dispatch = await this.outbox.dispatchDirect(outboxInput);
      syncStatus = dispatch.syncStatus;
      syncError = dispatch.syncError;
    } else {
      const secret = (process.env.INTERNAL_SERVICE_SECRET || '').trim();
      if (!secret) {
        syncStatus = 'BLOCKED';
        syncError = 'INTERNAL_SERVICE_SECRET is not configured on Admin backend.';
      } else {
        try {
          const response = await fetch(targetUrl, {
            method: 'POST',
            signal: AbortSignal.timeout(8000),
            headers: {
              'Content-Type': 'application/json',
              'X-Internal-Service-Key': secret,
              'X-Idempotency-Key': idempotencyKey,
            },
            body: JSON.stringify(outboxInput.payload),
          });
          if (!response.ok) {
            syncStatus = 'FAILED';
            syncError = `customer-backend returned HTTP ${response.status}`;
          } else {
            syncStatus = 'SYNCED';
          }
        } catch (e: any) {
          syncStatus = 'FAILED';
          syncError = String(e?.message || 'Failed to reach customer-backend').slice(0, 180);
        }
      }
    }

    const message =
      syncStatus === 'SYNCED'
        ? `Customer status updated to ${dto.status} and synced to mobile app.`
        : `Customer status saved as ${dto.status} locally, but mobile sync is ${syncStatus}${syncError ? ` (${syncError})` : ''}. Queued for retry.`;

    return {
      data: updated,
      meta: { syncStatus, syncError, outboxId },
      syncStatus,
      syncError,
      outboxId,
      message,
    };
  }

  async updateVerificationStatus(_id: string, _dto: UpdateCustomerVerificationDto) {
    throw new ConflictException(
      'Direct verification status overrides are disabled. Review evidence and decide via the Verification Queue (/verification) so the decision syncs authoritatively to the Customer app.',
    );
  }

  async getReports(id: string, q: PaginationQueryDto) {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    if (!customer) throw new NotFoundException('Customer not found');

    const where: Prisma.UserReportWhereInput = {
      OR: [
        { AND: [{ reportedUserId: id }, { reportedUserType: 'CUSTOMER' }] },
        { AND: [{ reporterId: id }, { reporterType: 'CUSTOMER' }] },
      ],
    };

    const [totalItems, list] = await this.prisma.$transaction([
      this.prisma.userReport.count({ where }),
      this.prisma.userReport.findMany({
        where,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    const totalPages = Math.ceil(totalItems / q.pageSize);
    return {
      data: list,
      meta: {
        page: q.page,
        pageSize: q.pageSize,
        totalItems,
        totalPages,
        hasNext: q.page < totalPages,
        hasPrevious: q.page > 1,
      },
    };
  }

  async adjustWallet(_id: string, _dto: AdjustWalletDto, _admin: AuthStaffPayload) {
    throw new ForbiddenException(
      'Arbitrary customer credits balance edits are disabled. Balances change only through verified payments, booking charges, or approved refunds.',
    );
  }

  async getTickets(id: string, q: PaginationQueryDto) {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    if (!customer) throw new NotFoundException('Customer not found');

    const where = { userId: id, userType: 'CUSTOMER' };
    const [totalItems, list] = await this.prisma.$transaction([
      this.prisma.supportTicket.count({ where }),
      this.prisma.supportTicket.findMany({
        where,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    const totalPages = Math.ceil(totalItems / q.pageSize);
    return {
      data: list,
      meta: {
        page: q.page,
        pageSize: q.pageSize,
        totalItems,
        totalPages,
        hasNext: q.page < totalPages,
        hasPrevious: q.page > 1,
      },
    };
  }
}
