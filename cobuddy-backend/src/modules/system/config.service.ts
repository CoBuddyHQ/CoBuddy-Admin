import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.module';
import { MasterDataService } from '@/modules/master-data/master-data.service';
import { UpdateConfigDto } from './dto/update-config.dto';

@Injectable()
export class ConfigService {
  constructor(
    private prisma: PrismaService,
    @Optional() private readonly masterData?: MasterDataService,
  ) {}

  async getConfig() {
    let config = await this.prisma.systemDefault.findUnique({
      where: { id: 'singleton' },
    });
    if (!config) {
      config = await this.prisma.systemDefault.create({
        data: { id: 'singleton' },
      });
    }
    return { data: config, message: 'System config fetched' };
  }

  async updateConfig(dto: UpdateConfigDto) {
    let config = await this.prisma.systemDefault.findUnique({
      where: { id: 'singleton' },
    });
    if (!config) {
      config = await this.prisma.systemDefault.create({
        data: { id: 'singleton', ...dto },
      });
    } else {
      config = await this.prisma.systemDefault.update({
        where: { id: 'singleton' },
        data: dto,
      });
    }

    const appCfg = await this.prisma.appConfig.findUnique({
      where: { configKey: 'admin-system-config' },
    });
    if (appCfg?.value && typeof appCfg.value === 'object' && !Array.isArray(appCfg.value)) {
      const current = appCfg.value as Record<string, any>;
      const next = {
        ...current,
        commission: {
          ...(current.commission || {}),
          platformFeePercentage: config.platformFeePercent,
        },
        serviceHours: {
          ...(current.serviceHours || {}),
          openTime: config.serviceHoursOpen,
          closeTime: config.serviceHoursClose,
        },
      };
      await this.prisma.appConfig.update({
        where: { configKey: 'admin-system-config' },
        data: { value: next },
      });
    }

    this.masterData?.invalidateBundleCache();
    return { data: config, message: 'System config updated' };
  }
}
