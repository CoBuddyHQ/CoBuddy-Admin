import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.module';
import { MasterDataService } from '@/modules/master-data/master-data.service';
import { Prisma } from '@prisma/client';
import { CreateAppConfigDto } from './dto/create-app-config.dto';
import { UpdateAppConfigDto } from './dto/update-app-config.dto';

const SYSTEM_CONFIG_KEY = 'admin-system-config';

function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function validateFiniteInt(
  label: string,
  raw: unknown,
  min: number,
  max: number,
): number | undefined {
  if (raw === undefined || raw === null) return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < min || n > max) {
    throw new BadRequestException(`${label} must be an integer between ${min} and ${max}.`);
  }
  return n;
}

@Injectable()
export class AppConfigsService {
  constructor(
    private prisma: PrismaService,
    @Optional() private readonly masterData?: MasterDataService,
  ) {}

  private validateBookingPolicyConfig(configKey: string, value: unknown) {
    if (configKey !== SYSTEM_CONFIG_KEY || value === undefined || value === null) return;
    if (typeof value !== 'object' || Array.isArray(value)) {
      throw new BadRequestException('admin-system-config value must be an object.');
    }
    const booking = (value as Record<string, any>).booking;
    if (booking === undefined || booking === null) return;
    if (typeof booking !== 'object' || Array.isArray(booking)) {
      throw new BadRequestException('booking configuration must be an object.');
    }

    if (booking.timezone !== undefined) {
      if (
        typeof booking.timezone !== 'string' ||
        !booking.timezone.trim() ||
        !isValidTimeZone(booking.timezone.trim())
      ) {
        throw new BadRequestException(
          'booking.timezone must be a valid IANA timezone (e.g. Asia/Kolkata).',
        );
      }
    }

    const advanceWindowDays = validateFiniteInt(
      'booking.advanceWindowDays',
      booking.advanceWindowDays,
      1,
      30,
    );
    const bookNowLeadMinutes = validateFiniteInt(
      'booking.bookNowLeadMinutes',
      booking.bookNowLeadMinutes,
      15,
      240,
    );
    const bookNowAcceptMinutes = validateFiniteInt(
      'booking.bookNowAcceptMinutes',
      booking.bookNowAcceptMinutes,
      5,
      60,
    );
    const sameDayAcceptMinutes = validateFiniteInt(
      'booking.sameDayAcceptMinutes',
      booking.sameDayAcceptMinutes,
      10,
      360,
    );
    const advanceAcceptMinutes = validateFiniteInt(
      'booking.advanceAcceptMinutes',
      booking.advanceAcceptMinutes,
      30,
      1440,
    );
    const bookNowPayHoldMinutes = validateFiniteInt(
      'booking.bookNowPayHoldMinutes',
      booking.bookNowPayHoldMinutes,
      5,
      30,
    );
    const sameDayPayHoldMinutes = validateFiniteInt(
      'booking.sameDayPayHoldMinutes',
      booking.sameDayPayHoldMinutes,
      5,
      60,
    );
    const advancePayHoldMinutes = validateFiniteInt(
      'booking.advancePayHoldMinutes',
      booking.advancePayHoldMinutes,
      10,
      120,
    );
    const travelPrepMinutes = validateFiniteInt(
      'booking.travelPrepMinutes',
      booking.travelPrepMinutes,
      10,
      120,
    );
    const betweenSessionGapMinutes = validateFiniteInt(
      'booking.betweenSessionGapMinutes',
      booking.betweenSessionGapMinutes,
      0,
      180,
    );
    const minAcceptWindowMinutes = validateFiniteInt(
      'booking.minAcceptWindowMinutes',
      booking.minAcceptWindowMinutes,
      1,
      30,
    );

    let bookNowMaxHoursAway: number | undefined;
    if (booking.bookNowMaxHoursAway !== undefined && booking.bookNowMaxHoursAway !== null) {
      const n = Number(booking.bookNowMaxHoursAway);
      if (!Number.isFinite(n) || n < 0.5 || n > 6) {
        throw new BadRequestException(
          'booking.bookNowMaxHoursAway must be between 0.5 and 6 hours.',
        );
      }
      bookNowMaxHoursAway = n;
    }

    if (
      booking.allowCrossMidnightEnd !== undefined &&
      typeof booking.allowCrossMidnightEnd !== 'boolean'
    ) {
      throw new BadRequestException('booking.allowCrossMidnightEnd must be a boolean.');
    }

    if (booking.durationOptionsHours !== undefined) {
      if (
        !Array.isArray(booking.durationOptionsHours) ||
        booking.durationOptionsHours.length === 0
      ) {
        throw new BadRequestException(
          'booking.durationOptionsHours must be a non-empty array of integers (1-8).',
        );
      }
      const seen = new Set<number>();
      for (const item of booking.durationOptionsHours) {
        const h = Number(item);
        if (!Number.isInteger(h) || h < 1 || h > 8) {
          throw new BadRequestException(
            'booking.durationOptionsHours items must be integers between 1 and 8.',
          );
        }
        if (seen.has(h)) {
          throw new BadRequestException('booking.durationOptionsHours must contain unique values.');
        }
        seen.add(h);
      }
    }

    const effectiveMaxMin = (bookNowMaxHoursAway ?? 2) * 60;
    const effectiveLeadMin = bookNowLeadMinutes ?? 60;
    if (effectiveLeadMin > effectiveMaxMin) {
      throw new BadRequestException(
        'booking.bookNowLeadMinutes cannot exceed booking.bookNowMaxHoursAway * 60.',
      );
    }
    const effectiveMinAccept = minAcceptWindowMinutes ?? 5;
    const effectivePayHold = bookNowPayHoldMinutes ?? 10;
    const effectiveTravel = travelPrepMinutes ?? 30;
    if (effectiveMinAccept + effectivePayHold + effectiveTravel > effectiveMaxMin) {
      throw new BadRequestException(
        'minAcceptWindowMinutes + bookNowPayHoldMinutes + travelPrepMinutes cannot exceed bookNowMaxHoursAway * 60.',
      );
    }
    void advanceWindowDays;
    void bookNowAcceptMinutes;
    void sameDayAcceptMinutes;
    void advanceAcceptMinutes;
    void sameDayPayHoldMinutes;
    void advancePayHoldMinutes;
    void betweenSessionGapMinutes;
  }

  private async syncSystemDefaultFromConfig(configKey: string, value: unknown) {
    if (
      configKey !== SYSTEM_CONFIG_KEY ||
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value)
    ) {
      return;
    }
    const cfg = value as Record<string, any>;
    const data: Record<string, any> = {};
    const fee = Number(cfg?.commission?.platformFeePercentage);
    if (Number.isFinite(fee) && fee >= 0 && fee <= 100) {
      data.platformFeePercent = fee;
    }
    const openTime =
      typeof cfg?.serviceHours?.openTime === 'string' ? cfg.serviceHours.openTime.trim() : '';
    const closeTime =
      typeof cfg?.serviceHours?.closeTime === 'string' ? cfg.serviceHours.closeTime.trim() : '';
    if (openTime) data.serviceHoursOpen = openTime;
    if (closeTime) data.serviceHoursClose = closeTime;

    if (Object.keys(data).length > 0) {
      await this.prisma.systemDefault.upsert({
        where: { id: 'singleton' },
        create: { id: 'singleton', ...data },
        update: data,
      });
    }
  }

  async findAll() {
    const list = await this.prisma.appConfig.findMany({
      orderBy: { configKey: 'asc' },
    });
    return { data: list, message: 'App configs fetched' };
  }

  async findByKey(configKey: string) {
    const cfg = await this.prisma.appConfig.findUnique({ where: { configKey } });
    return { data: cfg, message: 'App config fetched' };
  }

  async upsertByKey(configKey: string, dto: UpdateAppConfigDto) {
    if (dto.value !== undefined) {
      this.validateBookingPolicyConfig(configKey, dto.value);
    }
    const updateData: any = {};
    if (dto.value !== undefined) updateData.value = dto.value;
    if (dto.description !== undefined) updateData.description = dto.description;

    const cfg = await this.prisma.appConfig.upsert({
      where: { configKey },
      create: {
        configKey,
        value: dto.value ?? Prisma.JsonNull,
        description: dto.description || null,
      },
      update: updateData,
    });
    if (dto.value !== undefined) {
      await this.syncSystemDefaultFromConfig(configKey, dto.value);
    }
    this.masterData?.invalidateBundleCache();
    return { data: cfg, message: 'App config saved' };
  }

  async findOne(id: string) {
    const cfg = await this.prisma.appConfig.findUnique({ where: { id } });
    if (!cfg) throw new NotFoundException('App config not found');
    return { data: cfg, message: 'App config fetched' };
  }

  async create(dto: CreateAppConfigDto) {
    this.validateBookingPolicyConfig(dto.configKey, dto.value);
    const existing = await this.prisma.appConfig.findUnique({
      where: { configKey: dto.configKey },
    });
    if (existing) throw new ConflictException('Config key already exists');

    const cfg = await this.prisma.appConfig.create({
      data: {
        configKey: dto.configKey,
        value: dto.value ?? Prisma.JsonNull,
        description: dto.description || null,
      },
    });
    await this.syncSystemDefaultFromConfig(dto.configKey, dto.value);
    this.masterData?.invalidateBundleCache();
    return { data: cfg, message: 'App config created' };
  }

  async update(id: string, dto: UpdateAppConfigDto) {
    const existing = await this.prisma.appConfig.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('App config not found');
    if (dto.value !== undefined) {
      this.validateBookingPolicyConfig(existing.configKey, dto.value);
    }

    const updateData: any = {};
    if (dto.value !== undefined) updateData.value = dto.value;
    if (dto.description !== undefined) updateData.description = dto.description;

    const cfg = await this.prisma.appConfig.update({
      where: { id },
      data: updateData,
    });
    if (dto.value !== undefined) {
      await this.syncSystemDefaultFromConfig(existing.configKey, dto.value);
    }
    this.masterData?.invalidateBundleCache();
    return { data: cfg, message: 'App config updated' };
  }

  async remove(id: string) {
    const existing = await this.prisma.appConfig.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('App config not found');
    await this.prisma.appConfig.delete({ where: { id } });
    this.masterData?.invalidateBundleCache();
    return { data: { ok: true }, message: 'App config deleted' };
  }
}
