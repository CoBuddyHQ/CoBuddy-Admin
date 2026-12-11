import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  // Only essential reference data. Never create identities, balances or business activity.
  await prisma.appLanguage.upsert({
    where: { code: 'en' },
    update: {},
    create: { code: 'en', name: 'English', active: true },
  });
  await prisma.appConfig.upsert({
    where: { configKey: 'admin-system-config' },
    update: {},
    create: {
      configKey: 'admin-system-config',
      description: 'Default CoBuddy Admin platform configuration',
      value: {
        commission: {
          platformFeePercentage: 15,
          minimumWithdrawalAmount: 1000,
          paymentGatewayFeePercentage: 2,
          taxPercentage: 18,
          minimumPayoutThreshold: 100,
        },
        pricing: {
          baseHourlyRateLimit: { min: 200, max: 2000 },
          specialEventMultiplierLimit: 2.0,
          cancellationFeePercentage: 10,
          flatServiceFeeAmount: 50,
          newCitySuggestedRateFallback: { min: 500, max: 900 },
        },
        safetyBonusRule: { incidentFreeMonths: 1, bonusAmount: 100 },
        serviceHours: { openTime: '06:00', closeTime: '23:00' },
        safety: { sosHoldToTriggerSeconds: 3 },
        customerInterestSelectionLimits: { min: 3, max: 10 },
        companionCategorySelectionLimits: { min: 1, max: 3 },
        companionServiceAreaLimits: { min: 1, max: 8 },
        booking: { overlappingSessionConflictDetection: true },
        wallet: { maxWalletBalance: 50000 },
        walletBalanceLimits: { nonKycMax: 10000, kycVerifiedMax: null },
      },
    },
  });
  await prisma.systemDefault.upsert({
    where: { id: 'singleton' },
    update: {},
    create: {
      id: 'singleton',
      platformFeePercent: 15,
      serviceHoursOpen: '06:00',
      serviceHoursClose: '23:00',
    },
  });
  console.log('Reference data initialized. Existing records and credentials were not changed.');
  console.log('Create the first administrator separately using npm run admin:bootstrap.');
}

main()
  .catch(() => {
    console.error('Reference initialization failed. Check database connectivity and migrations.');
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
