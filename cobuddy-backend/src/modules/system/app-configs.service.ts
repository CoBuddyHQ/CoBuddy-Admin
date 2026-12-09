import { Injectable, NotFoundException, ConflictException, Optional } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.module';
import { MasterDataService } from '@/modules/master-data/master-data.service';
import { Prisma } from '@prisma/client';
import { CreateAppConfigDto } from './dto/create-app-config.dto';
import { UpdateAppConfigDto } from './dto/update-app-config.dto';

const SYSTEM_CONFIG_KEY = 'admin-system-config';

@Injectable()
export class AppConfigsService {
  constructor(
    private prisma: PrismaService,
    @Optional() private readonly masterData?: MasterDataService,
  ) {}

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
