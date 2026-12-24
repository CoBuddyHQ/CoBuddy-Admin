import { Injectable, NotFoundException, ForbiddenException, Logger } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.module';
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
  constructor(private prisma: PrismaService) {}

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

  private readonly logger = new Logger(CustomersService.name);

  async updateStatus(id: string, dto: UpdateCustomerStatusDto) {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    if (!customer) throw new NotFoundException('Customer not found');
    const updated = await this.prisma.customer.update({
      where: { id },
      data: { status: dto.status },
      select: CUSTOMER_PUBLIC_SELECT,
    });

    const isBanned = dto.status === 'SUSPENDED' || dto.status === 'BANNED';
    const customerApiUrl = (process.env.CUSTOMER_API_URL || 'http://customer-backend:4002').replace(
      /\/+$/,
      '',
    );
    try {
      const response = await fetch(
        `${customerApiUrl}/api/v1/internal/bookings/customers/${encodeURIComponent(id)}/ban`,
        {
          method: 'POST',
          signal: AbortSignal.timeout(5000),
          headers: {
            'Content-Type': 'application/json',
            'X-Internal-Service-Key':
              process.env.INTERNAL_SERVICE_SECRET ||
              'local-audit-placeholder-not-a-secret-20261018',
          },
          body: JSON.stringify({
            isBanned,
            reason: `Account status updated to ${dto.status} by Admin`,
            phone: customer.phone,
          }),
        },
      );
      if (!response.ok) throw new Error(`Customer API returned HTTP ${response.status}`);
      this.logger.log(
        `Synced customer ${id} ban status (isBanned: ${isBanned}) to customer-backend`,
      );
    } catch (e: any) {
      this.logger.warn(`Failed to dispatch S2S customer ban update: ${e?.message}`);
    }

    return { data: updated, message: `Customer status updated to ${dto.status}` };
  }

  async updateVerificationStatus(id: string, dto: UpdateCustomerVerificationDto) {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    if (!customer) throw new NotFoundException('Customer not found');
    const updated = await this.prisma.customer.update({
      where: { id },
      data: { verificationStatus: dto.verificationStatus },
      select: CUSTOMER_PUBLIC_SELECT,
    });
    return { data: updated, message: `Verification status updated to ${dto.verificationStatus}` };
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
