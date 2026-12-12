import 'dotenv/config';
import {
  CancellationReasonAppliesTo,
  InterestType,
  PrismaClient,
  ReviewTagAppliesTo,
  ReviewTagPolarity,
} from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  // Only essential reference data. Never create identities, balances or business activity.
  const appLanguages = [
    { id: 'ALANG-1', code: 'en', name: 'English' },
    { id: 'ALANG-2', code: 'hi', name: 'Hindi' },
    { id: 'ALANG-3', code: 'mr', name: 'Marathi' },
    { id: 'ALANG-4', code: 'gu', name: 'Gujarati' },
    { id: 'ALANG-5', code: 'bn', name: 'Bengali' },
  ];
  for (const a of appLanguages) {
    await prisma.appLanguage.upsert({
      where: { code: a.code },
      update: { name: a.name, active: true },
      create: { id: a.id, code: a.code, name: a.name, active: true },
    });
  }

  const appConfigs = [
    {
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
    {
      configKey: 'admin-app-config',
      description: 'Mobile app version and maintenance configuration',
      value: {
        minVersionAndroid: '1.0.0',
        minVersionIos: '1.0.0',
        forceUpdateAndroid: false,
        forceUpdateIos: false,
        maintenanceMode: false,
        maintenanceMessage:
          'We are currently performing scheduled maintenance. Please check back shortly.',
      },
    },
    {
      configKey: 'platform.legal',
      description: 'Platform support and legal contact details',
      value: {
        contactEmail: 'support@cobuddy.club',
        supportPhone: '+91 80000 12345',
        termsUrl: 'https://cobuddy.club/terms',
        privacyUrl: 'https://cobuddy.club/privacy',
      },
    },
    {
      configKey: 'discovery.ui',
      description: 'Discovery home layout settings',
      value: {
        enableDarkThemeDefault: true,
        homeScreenLayout: 'GRID',
        featuredSectionTitle: 'Featured companions',
        maxFeaturedCompanions: 10,
      },
    },
    {
      configKey: 'booking_policy',
      description: 'Booking duration and cancellation refund policy',
      value: {
        minBookingDurationMins: 60,
        maxBookingDurationMins: 480,
        cancellationGracePeriodMins: 30,
        autoCancelUnacceptedMins: 15,
        cancellationRefundTiers: [
          { id: 't1', noticeHoursMin: 48, noticeHoursMax: null, refundPercent: 100 },
          { id: 't2', noticeHoursMin: 24, noticeHoursMax: 48, refundPercent: 50 },
          { id: 't3', noticeHoursMin: 0, noticeHoursMax: 24, refundPercent: 0 },
        ],
      },
    },
  ];
  for (const cfg of appConfigs) {
    await prisma.appConfig.upsert({
      where: { configKey: cfg.configKey },
      update: {},
      create: cfg,
    });
  }

  await prisma.systemDefault.upsert({
    where: { id: 'singleton' },
    update: {},
    create: {
      id: 'singleton',
      defaultCurrency: 'INR',
      defaultLanguage: 'en',
      platformFeePercent: 15,
      serviceHoursOpen: '06:00',
      serviceHoursClose: '23:00',
    },
  });

  await prisma.discoveryRankingConfig.upsert({
    where: { id: 'singleton' },
    update: {},
    create: {
      id: 'singleton',
      trustScoreWeight: 0.35,
      ratingWeight: 0.25,
      responseTimeWeight: 0.15,
      acceptRateWeight: 0.1,
      sessionCompletionWeight: 0.1,
      proximityBonusWeight: 0.05,
      minTrustScoreForTopPool: 80,
      minAcceptanceRatePercent: 70,
      newCompanionBoostPercent: 20,
    },
  });

  await prisma.verificationThreshold.upsert({
    where: { id: 'singleton' },
    update: {},
    create: {
      id: 'singleton',
      autoApproveThreshold: 90,
      autoRejectThreshold: 30,
      livenessRequired: true,
    },
  });

  const citiesData = [
    {
      id: 'CITY-1',
      cityCode: 'BOM',
      name: { en: 'Mumbai', hi: 'मुंबई' },
      state: 'Maharashtra',
      lat: 19.076,
      lng: 72.8777,
    },
    {
      id: 'CITY-2',
      cityCode: 'DEL',
      name: { en: 'Delhi', hi: 'दिल्ली' },
      state: 'Delhi',
      lat: 28.6139,
      lng: 77.209,
    },
    {
      id: 'CITY-3',
      cityCode: 'BLR',
      name: { en: 'Bangalore', hi: 'बैंगलोर' },
      state: 'Karnataka',
      lat: 12.9716,
      lng: 77.5946,
    },
    {
      id: 'CITY-4',
      cityCode: 'PNQ',
      name: { en: 'Pune', hi: 'पुणे' },
      state: 'Maharashtra',
      lat: 18.5204,
      lng: 73.8567,
    },
    {
      id: 'CITY-5',
      cityCode: 'HYD',
      name: { en: 'Hyderabad', hi: 'हैदराबाद' },
      state: 'Telangana',
      lat: 17.385,
      lng: 78.4867,
    },
    {
      id: 'CITY-6',
      cityCode: 'MAA',
      name: { en: 'Chennai', hi: 'चेन्नई' },
      state: 'Tamil Nadu',
      lat: 13.0827,
      lng: 80.2707,
    },
    {
      id: 'CITY-7',
      cityCode: 'CCU',
      name: { en: 'Kolkata', hi: 'कोलकाता' },
      state: 'West Bengal',
      lat: 22.5726,
      lng: 88.3639,
    },
    {
      id: 'CITY-8',
      cityCode: 'AMD',
      name: { en: 'Ahmedabad', hi: 'अहमदाबाद' },
      state: 'Gujarat',
      lat: 23.0225,
      lng: 72.5714,
    },
    {
      id: 'CITY-9',
      cityCode: 'JAI',
      name: { en: 'Jaipur', hi: 'जयपुर' },
      state: 'Rajasthan',
      lat: 26.9124,
      lng: 75.7873,
    },
    {
      id: 'CITY-10',
      cityCode: 'STV',
      name: { en: 'Surat', hi: 'सूरत' },
      state: 'Gujarat',
      lat: 21.1702,
      lng: 72.8311,
    },
    {
      id: 'CITY-11',
      cityCode: 'BHO',
      name: { en: 'Bhopal', hi: 'भोपाल' },
      state: 'Madhya Pradesh',
      lat: 23.2599,
      lng: 77.4126,
    },
  ];
  const resolvedCityIds = new Map<string, string>();
  for (const c of citiesData) {
    const row = await prisma.city.upsert({
      where: { cityCode: c.cityCode },
      update: {},
      create: {
        ...c,
        active: true,
        serviceHoursOpen: '06:00',
        serviceHoursClose: '23:00',
      },
    });
    resolvedCityIds.set(c.id, row.id);
  }

  const areasData = [
    {
      id: 'AREA-1',
      cityRef: 'CITY-1',
      name: { en: 'Bandra', hi: 'बांद्रा' },
      lat: 19.0596,
      lng: 72.8295,
    },
    {
      id: 'AREA-2',
      cityRef: 'CITY-1',
      name: { en: 'Andheri', hi: 'अंधेरी' },
      lat: 19.1136,
      lng: 72.8697,
    },
    {
      id: 'AREA-3',
      cityRef: 'CITY-1',
      name: { en: 'Lower Parel', hi: 'लोअर परेल' },
      lat: 18.9977,
      lng: 72.8376,
    },
    {
      id: 'AREA-4',
      cityRef: 'CITY-2',
      name: { en: 'Connaught Place', hi: 'कनॉट प्लेस' },
      lat: 28.6315,
      lng: 77.2167,
    },
    {
      id: 'AREA-5',
      cityRef: 'CITY-2',
      name: { en: 'Hauz Khas', hi: 'हौज खास' },
      lat: 28.5494,
      lng: 77.2001,
    },
    {
      id: 'AREA-6',
      cityRef: 'CITY-3',
      name: { en: 'Indiranagar', hi: 'इंदिरानगर' },
      lat: 12.9784,
      lng: 77.6408,
    },
    {
      id: 'AREA-7',
      cityRef: 'CITY-3',
      name: { en: 'Koramangala', hi: 'कोरमंगला' },
      lat: 12.9352,
      lng: 77.6245,
    },
    {
      id: 'AREA-8',
      cityRef: 'CITY-4',
      name: { en: 'Koregaon Park', hi: 'कोरेगांव पार्क' },
      lat: 18.5362,
      lng: 73.894,
    },
    {
      id: 'AREA-9',
      cityRef: 'CITY-5',
      name: { en: 'Banjara Hills', hi: 'बंजारा हिल्स' },
      lat: 17.4156,
      lng: 78.4347,
    },
    {
      id: 'AREA-10',
      cityRef: 'CITY-11',
      name: { en: 'Arera Colony', hi: 'अरेरा कॉलोनी' },
      lat: 23.2167,
      lng: 77.4344,
    },
    {
      id: 'AREA-11',
      cityRef: 'CITY-11',
      name: { en: 'MP Nagar', hi: 'एमपी नगर' },
      lat: 23.2313,
      lng: 77.4326,
    },
  ];
  for (const a of areasData) {
    const cityId = resolvedCityIds.get(a.cityRef);
    if (!cityId) continue;
    await prisma.area.upsert({
      where: { id: a.id },
      update: {},
      create: { id: a.id, cityId, name: a.name, active: true, lat: a.lat, lng: a.lng },
    });
  }

  for (const cityId of resolvedCityIds.values()) {
    await prisma.matchmakingConfig.upsert({
      where: { cityId },
      update: {},
      create: {
        cityId,
        searchRadiusKm: 25,
        maxCompanionSuggestions: 10,
        companionAcceptDeadlineMins: 15,
        autoRetryCount: 2,
      },
    });
  }

  const interestsData = [
    {
      id: 'INT-1',
      name: { en: 'Italian Cuisine', hi: 'इटालियन' },
      type: InterestType.CUISINE,
      icon: 'pizza',
      basePriceMultiplier: 1.0,
    },
    {
      id: 'INT-2',
      name: { en: 'Museums', hi: 'संग्रहालय' },
      type: InterestType.ACTIVITY,
      icon: 'bank',
      basePriceMultiplier: 1.2,
    },
    {
      id: 'INT-3',
      name: { en: 'Cafe Hopping', hi: 'कैफे घूमना' },
      type: InterestType.ACTIVITY,
      icon: 'coffee',
      basePriceMultiplier: 1.0,
    },
    {
      id: 'INT-4',
      name: { en: 'Movies', hi: 'फिल्में' },
      type: InterestType.ACTIVITY,
      icon: 'popcorn',
      basePriceMultiplier: 1.0,
    },
    {
      id: 'INT-5',
      name: { en: 'Concerts', hi: 'समारोह' },
      type: InterestType.ACTIVITY,
      icon: 'ticket-confirmation',
      basePriceMultiplier: 1.5,
    },
    {
      id: 'INT-6',
      name: { en: 'Parks', hi: 'पार्क' },
      type: InterestType.ACTIVITY,
      icon: 'tree',
      basePriceMultiplier: 1.0,
    },
    {
      id: 'INT-7',
      name: { en: 'Sightseeing', hi: 'दर्शनीय स्थल' },
      type: InterestType.ACTIVITY,
      icon: 'camera',
      basePriceMultiplier: 1.2,
    },
    {
      id: 'INT-8',
      name: { en: 'Clubbing', hi: 'क्लबिंग' },
      type: InterestType.ACTIVITY,
      icon: 'glass-cocktail',
      basePriceMultiplier: 1.5,
    },
    {
      id: 'INT-9',
      name: { en: 'Art Galleries', hi: 'कला दीर्घाएँ' },
      type: InterestType.ACTIVITY,
      icon: 'palette',
      basePriceMultiplier: 1.2,
    },
    {
      id: 'INT-10',
      name: { en: 'Hiking', hi: 'हाइकिंग' },
      type: InterestType.ACTIVITY,
      icon: 'hiking',
      basePriceMultiplier: 1.5,
    },
    {
      id: 'INT-11',
      name: { en: 'Board Games', hi: 'बोर्ड गेम्स' },
      type: InterestType.ACTIVITY,
      icon: 'dice-multiple',
      basePriceMultiplier: 1.0,
    },
    {
      id: 'INT-12',
      name: { en: 'Karaoke', hi: 'कराओके' },
      type: InterestType.ACTIVITY,
      icon: 'microphone',
      basePriceMultiplier: 1.2,
    },
    {
      id: 'INT-13',
      name: { en: 'Gaming', hi: 'गेमिंग' },
      type: InterestType.ACTIVITY,
      icon: 'controller-classic',
      basePriceMultiplier: 1.0,
    },
  ];
  for (const i of interestsData) {
    await prisma.interest.upsert({
      where: { id: i.id },
      update: {},
      create: { ...i, active: true },
    });
  }

  const spokenLangs = [
    { id: 'LANG-1', code: 'HI', name: 'Hindi' },
    { id: 'LANG-2', code: 'EN', name: 'English' },
    { id: 'LANG-3', code: 'HING', name: 'Hinglish' },
    { id: 'LANG-4', code: 'BN', name: 'Bengali' },
    { id: 'LANG-5', code: 'MR', name: 'Marathi' },
    { id: 'LANG-6', code: 'TE', name: 'Telugu' },
    { id: 'LANG-7', code: 'TA', name: 'Tamil' },
    { id: 'LANG-8', code: 'GU', name: 'Gujarati' },
    { id: 'LANG-9', code: 'UR', name: 'Urdu' },
    { id: 'LANG-10', code: 'KN', name: 'Kannada' },
    { id: 'LANG-11', code: 'OR', name: 'Odia' },
    { id: 'LANG-12', code: 'ML', name: 'Malayalam' },
    { id: 'LANG-13', code: 'PA', name: 'Punjabi' },
    { id: 'LANG-14', code: 'FR', name: 'French' },
    { id: 'LANG-15', code: 'ES', name: 'Spanish' },
  ];
  for (const l of spokenLangs) {
    await prisma.spokenLanguage.upsert({
      where: { code: l.code },
      update: {},
      create: { ...l, active: true },
    });
  }

  const ticketCats = [
    { id: 'TC-1', code: 'payment_payout', label: { en: 'Payment & Payout', hi: 'भुगतान' } },
    {
      id: 'TC-2',
      code: 'booking_session',
      label: { en: 'Booking & Session Issue', hi: 'बुकिंग समस्या' },
    },
    { id: 'TC-3', code: 'safety_incident', label: { en: 'Safety Concern', hi: 'सुरक्षा चिंता' } },
    { id: 'TC-4', code: 'verification', label: { en: 'Verification', hi: 'सत्यापन' } },
    {
      id: 'TC-5',
      code: 'account_access',
      label: { en: 'Account & Tech Support', hi: 'खाता सहायता' },
    },
    { id: 'TC-6', code: 'dispute', label: { en: 'Dispute', hi: 'विवाद' } },
    { id: 'TC-7', code: 'general', label: { en: 'General', hi: 'सामान्य' } },
    {
      id: 'TC-8',
      code: 'age_minor_escalation',
      label: { en: 'Age / Minor Escalation', hi: 'आयु / नाबालिग वृद्धि' },
    },
    {
      id: 'TC-9',
      code: 'marketing_promo',
      label: { en: 'Promotions & Offers', hi: 'प्रचार और ऑफर' },
    },
    {
      id: 'TC-10',
      code: 'feedback',
      label: { en: 'Feedback & Suggestions', hi: 'प्रतिक्रिया और सुझाव' },
    },
  ];
  for (const t of ticketCats) {
    await prisma.ticketCategory.upsert({
      where: { code: t.code },
      update: {},
      create: { ...t, active: true },
    });
  }

  const incidentTypes = [
    { id: 'IT-1', code: 'harassment', label: { en: 'Harassment', hi: 'उत्पीड़न' } },
    { id: 'IT-2', code: 'safety_concern', label: { en: 'Safety Concern', hi: 'सुरक्षा चिंता' } },
    { id: 'IT-3', code: 'no_show', label: { en: 'No Show', hi: 'कोई उपस्थिति नहीं' } },
    { id: 'IT-4', code: 'payment_dispute', label: { en: 'Payment Dispute', hi: 'भुगतान विवाद' } },
    {
      id: 'IT-5',
      code: 'inappropriate_behavior',
      label: { en: 'Inappropriate Behavior', hi: 'अनुचित व्यवहार' },
    },
    { id: 'IT-6', code: 'emergency', label: { en: 'Emergency', hi: 'आपातकाल' } },
    {
      id: 'IT-7',
      code: 'unauthorized_recording',
      label: { en: 'Unauthorized Recording', hi: 'अनधिकृत रिकॉर्डिंग' },
    },
    {
      id: 'IT-8',
      code: 'privacy_violation',
      label: { en: 'Privacy Violation', hi: 'गोपनीयता उल्लंघन' },
    },
    { id: 'IT-9', code: 'scam', label: { en: 'Scam/Fraud', hi: 'घोटाला/धोखाधड़ी' } },
    {
      id: 'IT-10',
      code: 'no_show_customer',
      label: { en: 'Customer No-Show', hi: 'ग्राहक कोई उपस्थिति नहीं' },
    },
    { id: 'IT-11', code: 'other', label: { en: 'Other', hi: 'अन्य' } },
    {
      id: 'IT-12',
      code: 'identity_mismatch',
      label: { en: 'Identity Mismatch / Fake Profile', hi: 'पहचान बेमेल / नकली प्रोफ़ाइल' },
    },
  ];
  for (const i of incidentTypes) {
    await prisma.incidentType.upsert({
      where: { code: i.code },
      update: {},
      create: { ...i, active: true },
    });
  }

  const commStyles = [
    { id: 'CS-1', code: 'chatty', label: { en: 'Chatty', hi: 'बातूनी' } },
    { id: 'CS-2', code: 'balanced', label: { en: 'Balanced', hi: 'संतुलित' } },
    {
      id: 'CS-3',
      code: 'comfortable_with_quiet',
      label: { en: 'Comfortable with quiet', hi: 'शांत वातावरण में सहज' },
    },
    {
      id: 'CS-4',
      code: 'deep_conversations',
      label: { en: 'Deep Conversations', hi: 'गहरी बातचीत' },
    },
    { id: 'CS-5', code: 'listener', label: { en: 'Good Listener', hi: 'अच्छा श्रोता' } },
  ];
  for (const c of commStyles) {
    await prisma.communicationStyleOption.upsert({
      where: { code: c.code },
      update: {},
      create: { ...c, active: true },
    });
  }

  const paceOptions = [
    { id: 'AP-1', code: 'relaxed', label: { en: 'Relaxed', hi: 'आरामदायक' } },
    { id: 'AP-2', code: 'moderate', label: { en: 'Moderate', hi: 'मध्यम' } },
    { id: 'AP-3', code: 'active', label: { en: 'Active', hi: 'सक्रिय' } },
    { id: 'AP-4', code: 'very_active', label: { en: 'Very Active', hi: 'बहुत सक्रिय' } },
    { id: 'AP-5', code: 'slow_paced', label: { en: 'Slow Paced', hi: 'धीमी गति' } },
  ];
  for (const a of paceOptions) {
    await prisma.activityPaceOption.upsert({
      where: { code: a.code },
      update: {},
      create: { ...a, active: true },
    });
  }

  const durations = [
    { id: 'SD-1', minutes: 60, label: { en: '1 Hour', hi: '1 घंटा' } },
    { id: 'SD-2', minutes: 90, label: { en: '1.5 Hours', hi: '1.5 घंटे' } },
    { id: 'SD-3', minutes: 120, label: { en: '2 Hours', hi: '2 घंटे' } },
    { id: 'SD-4', minutes: 180, label: { en: '3 Hours', hi: '3 घंटे' } },
    { id: 'SD-5', minutes: 240, label: { en: '4 Hours', hi: '4 घंटे' } },
    { id: 'SD-6', minutes: 300, label: { en: '5 Hours', hi: '5 घंटे' } },
    { id: 'SD-7', minutes: 360, label: { en: '6 Hours', hi: '6 घंटे' } },
    { id: 'SD-8', minutes: 480, label: { en: '8 Hours', hi: '8 घंटे' } },
    { id: 'SD-9', minutes: 720, label: { en: '12 Hours', hi: '12 घंटे' } },
    { id: 'SD-10', minutes: 1440, label: { en: '24 Hours', hi: '24 घंटे' } },
  ];
  for (const s of durations) {
    await prisma.sessionDurationOption.upsert({
      where: { minutes: s.minutes },
      update: {},
      create: { ...s, active: true },
    });
  }

  const notifCats = [
    { id: 'NC-1', code: 'request', label: { en: 'Request', hi: 'अनुरोध' } },
    { id: 'NC-2', code: 'session', label: { en: 'Session', hi: 'सत्र' } },
    { id: 'NC-3', code: 'safety', label: { en: 'Safety', hi: 'सुरक्षा' } },
    { id: 'NC-4', code: 'payout', label: { en: 'Payout', hi: 'भुगतान' } },
    { id: 'NC-5', code: 'support', label: { en: 'Support', hi: 'समर्थन' } },
    { id: 'NC-6', code: 'policy', label: { en: 'Policy', hi: 'नीति' } },
    { id: 'NC-7', code: 'training', label: { en: 'Training', hi: 'प्रशिक्षण' } },
    { id: 'NC-8', code: 'system', label: { en: 'System', hi: 'प्रणाली' } },
    { id: 'NC-9', code: 'wallet', label: { en: 'Wallet', hi: 'वॉलेट' } },
    { id: 'NC-10', code: 'promotion', label: { en: 'Promotion', hi: 'प्रचार' } },
    { id: 'NC-11', code: 'reminder', label: { en: 'Reminder', hi: 'अनुस्मारक' } },
  ];
  for (const n of notifCats) {
    await prisma.notificationCategoryOption.upsert({
      where: { code: n.code },
      update: {},
      create: { ...n, active: true },
    });
  }

  const reviewTags = [
    {
      id: 'RT-1',
      code: 'punctual',
      label: { en: 'Punctual', hi: 'समय पर' },
      polarity: ReviewTagPolarity.PRAISE,
      appliesTo: ReviewTagAppliesTo.BOTH,
    },
    {
      id: 'RT-2',
      code: 'late',
      label: { en: 'Late', hi: 'देर से आए' },
      polarity: ReviewTagPolarity.CONCERN,
      appliesTo: ReviewTagAppliesTo.BOTH,
    },
    {
      id: 'RT-3',
      code: 'rude_unprofessional',
      label: { en: 'Rude / Unprofessional', hi: 'असभ्य / अव्यावसायिक' },
      polarity: ReviewTagPolarity.CONCERN,
      appliesTo: ReviewTagAppliesTo.BOTH,
    },
    {
      id: 'RT-4',
      code: 'made_uncomfortable',
      label: { en: 'Made me uncomfortable', hi: 'मुझे असहज किया' },
      polarity: ReviewTagPolarity.CONCERN,
      appliesTo: ReviewTagAppliesTo.BOTH,
    },
    {
      id: 'RT-5',
      code: 'respectful',
      label: { en: 'Respectful', hi: 'सम्मानजनक' },
      polarity: ReviewTagPolarity.PRAISE,
      appliesTo: ReviewTagAppliesTo.COMPANION_RATING_CUSTOMER,
    },
    {
      id: 'RT-6',
      code: 'good_communicator',
      label: { en: 'Good Communicator', hi: 'अच्छा संचारक' },
      polarity: ReviewTagPolarity.PRAISE,
      appliesTo: ReviewTagAppliesTo.COMPANION_RATING_CUSTOMER,
    },
    {
      id: 'RT-7',
      code: 'fun',
      label: { en: 'Fun', hi: 'मज़ेदार' },
      polarity: ReviewTagPolarity.PRAISE,
      appliesTo: ReviewTagAppliesTo.COMPANION_RATING_CUSTOMER,
    },
    {
      id: 'RT-8',
      code: 'no_show_risk',
      label: { en: 'No-show Risk', hi: 'न आने का जोखिम' },
      polarity: ReviewTagPolarity.CONCERN,
      appliesTo: ReviewTagAppliesTo.COMPANION_RATING_CUSTOMER,
    },
    {
      id: 'RT-9',
      code: 'great_listener',
      label: { en: 'Great Listener', hi: 'अच्छा श्रोता' },
      polarity: ReviewTagPolarity.PRAISE,
      appliesTo: ReviewTagAppliesTo.CUSTOMER_RATING_COMPANION,
    },
    {
      id: 'RT-10',
      code: 'dressed_well',
      label: { en: 'Dressed Well', hi: 'अच्छे कपड़े पहने' },
      polarity: ReviewTagPolarity.PRAISE,
      appliesTo: ReviewTagAppliesTo.CUSTOMER_RATING_COMPANION,
    },
    {
      id: 'RT-11',
      code: 'safe_comforting',
      label: { en: 'Safe & Comforting', hi: 'सुरक्षित और आरामदायक' },
      polarity: ReviewTagPolarity.PRAISE,
      appliesTo: ReviewTagAppliesTo.CUSTOMER_RATING_COMPANION,
    },
    {
      id: 'RT-12',
      code: 'catfished_fake_profile',
      label: { en: 'Catfished / Fake Profile', hi: 'नकली प्रोफ़ाइल' },
      polarity: ReviewTagPolarity.CONCERN,
      appliesTo: ReviewTagAppliesTo.CUSTOMER_RATING_COMPANION,
    },
    {
      id: 'RT-13',
      code: 'boring',
      label: { en: 'Boring', hi: 'उबाऊ' },
      polarity: ReviewTagPolarity.CONCERN,
      appliesTo: ReviewTagAppliesTo.CUSTOMER_RATING_COMPANION,
    },
  ];
  for (const r of reviewTags) {
    await prisma.reviewTagOption.upsert({
      where: { code: r.code },
      update: {},
      create: { ...r, active: true },
    });
  }

  const dispReasons = [
    {
      id: 'DR-1',
      code: 'payment_not_received',
      label: { en: 'Payment not received', hi: 'भुगतान प्राप्त नहीं हुआ' },
    },
    {
      id: 'DR-2',
      code: 'unfair_cancellation',
      label: { en: 'Unfair cancellation', hi: 'अनुचित रद्दीकरण' },
    },
    { id: 'DR-3', code: 'false_review', label: { en: 'False review', hi: 'झूठी समीक्षा' } },
    { id: 'DR-4', code: 'no_show', label: { en: 'No show', hi: 'कोई उपस्थिति नहीं' } },
    {
      id: 'DR-5',
      code: 'service_quality',
      label: { en: 'Service quality', hi: 'सेवा की गुणवत्ता' },
    },
    {
      id: 'DR-6',
      code: 'different_profile',
      label: { en: 'Companion different from profile', hi: 'साथी प्रोफ़ाइल से अलग था' },
    },
    {
      id: 'DR-7',
      code: 'early_end',
      label: { en: 'Session ended early', hi: 'सत्र जल्दी समाप्त हो गया' },
    },
    {
      id: 'DR-8',
      code: 'companion_late',
      label: { en: 'Companion was late', hi: 'साथी को देर हो गई थी' },
    },
    {
      id: 'DR-9',
      code: 'customer_late',
      label: { en: 'Customer was late', hi: 'ग्राहक को देर हो गई थी' },
    },
    { id: 'DR-10', code: 'safety_concern', label: { en: 'Safety Concern', hi: 'सुरक्षा चिंता' } },
    { id: 'DR-11', code: 'other', label: { en: 'Other', hi: 'अन्य' } },
  ];
  for (const d of dispReasons) {
    await prisma.disputeReason.upsert({
      where: { code: d.code },
      update: {},
      create: { ...d, active: true },
    });
  }

  const cancReasons = [
    {
      id: 'CR-1',
      code: 'schedule_conflict',
      label: { en: 'Schedule conflict', hi: 'समय का टकराव' },
      appliesTo: CancellationReasonAppliesTo.COMPANION_REJECT,
    },
    {
      id: 'CR-2',
      code: 'location_too_far',
      label: { en: 'Location too far', hi: 'स्थान बहुत दूर है' },
      appliesTo: CancellationReasonAppliesTo.COMPANION_REJECT,
    },
    {
      id: 'CR-3',
      code: 'not_comfortable_activity',
      label: { en: 'Not comfortable with activity', hi: 'गतिविधि के साथ असहज' },
      appliesTo: CancellationReasonAppliesTo.COMPANION_REJECT,
    },
    {
      id: 'CR-4',
      code: 'incomplete_profile',
      label: { en: 'Incomplete profile', hi: 'अपूर्ण प्रोफ़ाइल' },
      appliesTo: CancellationReasonAppliesTo.COMPANION_REJECT,
    },
    {
      id: 'CR-5',
      code: 'personal_emergency',
      label: { en: 'Personal emergency', hi: 'व्यक्तिगत आपातकाल' },
      appliesTo: CancellationReasonAppliesTo.ANY,
    },
    {
      id: 'CR-6',
      code: 'health_issue',
      label: { en: 'Health issue', hi: 'स्वास्थ्य समस्या' },
      appliesTo: CancellationReasonAppliesTo.COMPANION_CANCEL,
    },
    {
      id: 'CR-7',
      code: 'transport_problem',
      label: { en: 'Transport problem', hi: 'परिवहन समस्या' },
      appliesTo: CancellationReasonAppliesTo.COMPANION_CANCEL,
    },
    {
      id: 'CR-8',
      code: 'customer_request',
      label: { en: 'Customer request', hi: 'ग्राहक का अनुरोध' },
      appliesTo: CancellationReasonAppliesTo.COMPANION_EARLY_END,
    },
    {
      id: 'CR-9',
      code: 'safety_concern',
      label: { en: 'Safety concern', hi: 'सुरक्षा चिंता' },
      appliesTo: CancellationReasonAppliesTo.COMPANION_EARLY_END,
    },
    {
      id: 'CR-10',
      code: 'mutual_agreement',
      label: { en: 'Mutual agreement', hi: 'आपसी सहमति' },
      appliesTo: CancellationReasonAppliesTo.COMPANION_EARLY_END,
    },
    {
      id: 'CR-11',
      code: 'found_another_companion',
      label: { en: 'Found another companion', hi: 'एक और साथी मिल गया' },
      appliesTo: CancellationReasonAppliesTo.CUSTOMER_CANCEL,
    },
    {
      id: 'CR-12',
      code: 'booked_by_mistake',
      label: { en: 'Booked by mistake', hi: 'गलती से बुक हो गया' },
      appliesTo: CancellationReasonAppliesTo.CUSTOMER_CANCEL,
    },
    {
      id: 'CR-13',
      code: 'changed_mind',
      label: { en: 'Changed mind', hi: 'मन बदल गया' },
      appliesTo: CancellationReasonAppliesTo.CUSTOMER_CANCEL,
    },
    {
      id: 'CR-14',
      code: 'unresponsive',
      label: { en: 'Unresponsive', hi: 'अनुत्तरदायी' },
      appliesTo: CancellationReasonAppliesTo.ANY,
    },
  ];
  for (const c of cancReasons) {
    await prisma.cancellationReason.upsert({
      where: { code: c.code },
      update: {},
      create: { ...c, active: true },
    });
  }

  const kycDocs = [
    { id: 'KYC-1', code: 'AADHAAR', label: { en: 'Aadhaar Card', hi: 'आधार कार्ड' } },
    { id: 'KYC-2', code: 'PAN', label: { en: 'PAN Card', hi: 'पैन कार्ड' } },
    { id: 'KYC-3', code: 'PASSPORT', label: { en: 'Passport', hi: 'पासपोर्ट' } },
    {
      id: 'KYC-4',
      code: 'DRIVING_LICENSE',
      label: { en: 'Driving License', hi: 'ड्राइविंग लाइसेंस' },
    },
    { id: 'KYC-5', code: 'VOTER_ID', label: { en: 'Voter ID', hi: 'मतदाता पहचान पत्र' } },
  ];
  for (const k of kycDocs) {
    await prisma.kYCDocumentType.upsert({
      where: { code: k.code },
      update: {},
      create: { ...k, active: true },
    });
  }

  const placeTypes = [
    { id: 'PT-1', typeName: 'cafe', displayName: { en: 'Café', hi: 'कैफे' }, isAllowed: true },
    {
      id: 'PT-2',
      typeName: 'restaurant',
      displayName: { en: 'Restaurant', hi: 'भोजनालय' },
      isAllowed: true,
    },
    {
      id: 'PT-3',
      typeName: 'park',
      displayName: { en: 'Public Park', hi: 'सार्वजनिक पार्क' },
      isAllowed: true,
    },
    {
      id: 'PT-4',
      typeName: 'museum',
      displayName: { en: 'Gallery/Museum', hi: 'संग्रहालय' },
      isAllowed: true,
    },
    {
      id: 'PT-5',
      typeName: 'book_store',
      displayName: { en: 'Bookstore', hi: 'किताबों की दुकान' },
      isAllowed: true,
    },
    {
      id: 'PT-6',
      typeName: 'shopping_mall',
      displayName: { en: 'Shopping Mall', hi: 'शॉपिंग मॉल' },
      isAllowed: true,
    },
    {
      id: 'PT-7',
      typeName: 'lodging',
      displayName: { en: 'Hotel/Lodging', hi: 'होटल' },
      isAllowed: false,
    },
    { id: 'PT-8', typeName: 'bar', displayName: { en: 'Bar/Pub', hi: 'बार' }, isAllowed: false },
    {
      id: 'PT-9',
      typeName: 'movie_theater',
      displayName: { en: 'Movie Theater', hi: 'सिनेमा घर' },
      isAllowed: true,
    },
    {
      id: 'PT-10',
      typeName: 'amusement_park',
      displayName: { en: 'Amusement Park', hi: 'मनोरंजन पार्क' },
      isAllowed: true,
    },
  ];
  for (const p of placeTypes) {
    await prisma.placeTypeConfig.upsert({ where: { typeName: p.typeName }, update: {}, create: p });
  }

  const now = new Date();
  const policyDocs = [
    {
      docKey: 'TERMS',
      version: '1.0',
      title: 'Terms of Service',
      content:
        'CoBuddy is a curated public-venue social companionship platform. All meetups must occur in verified public spaces during service hours (06:00–23:00). Both parties agree to respectful conduct and strict adherence to safety policies.',
      titleI18n: { en: 'Terms of Service', hi: 'सेवा की शर्तें' },
      contentI18n: {
        en: 'CoBuddy is a curated public-venue social companionship platform. All meetups must occur in verified public spaces during service hours (06:00–23:00). Both parties agree to respectful conduct and strict adherence to safety policies.',
      },
      publishStatus: 'PUBLISHED',
      effectiveOn: now,
    },
    {
      docKey: 'PRIVACY',
      version: '1.0',
      title: 'Privacy Policy',
      content:
        'Personal phone numbers, KYC identity documents, and private safety logs are encrypted at rest and never shared directly between customers and companions.',
      titleI18n: { en: 'Privacy Policy', hi: 'गोपनीयता नीति' },
      contentI18n: {
        en: 'Personal phone numbers, KYC identity documents, and private safety logs are encrypted at rest and never shared directly between customers and companions.',
      },
      publishStatus: 'PUBLISHED',
      effectiveOn: now,
    },
    {
      docKey: 'SAFETY_GUIDELINES',
      version: '1.0',
      title: 'Public Venue & Meetup Safety Guidelines',
      content:
        'Always verify the 4-digit session passcode before starting, keep live safety check-ins active, and never relocate to a private residence or restricted venue.',
      titleI18n: { en: 'Public Venue & Meetup Safety Guidelines', hi: 'सुरक्षा दिशानिर्देश' },
      contentI18n: {
        en: 'Always verify the 4-digit session passcode before starting, keep live safety check-ins active, and never relocate to a private residence or restricted venue.',
      },
      publishStatus: 'PUBLISHED',
      effectiveOn: now,
    },
  ];
  for (const doc of policyDocs) {
    await prisma.policyDocument.upsert({
      where: { docKey_version: { docKey: doc.docKey, version: doc.version } },
      update: {},
      create: doc,
    });
  }

  const trainingModules = [
    {
      id: 'TRN-1',
      title: 'Public Venue Safety Protocol',
      audience: 'COMPANIONS',
      category: 'SAFETY',
      contentUrl: 'https://cobuddy.club/training/safety-protocol',
      passPctReq: 80,
      active: true,
      publishStatus: 'PUBLISHED',
      titleI18n: { en: 'Public Venue Safety Protocol', hi: 'सार्वजनिक स्थान सुरक्षा प्रोटोकॉल' },
      contentI18n: {
        en: 'Meet exclusively at approved cafes, malls, parks, museums, or bookstores. Confirm the session passcode on arrival and use SOS immediately if uncomfortable.',
      },
      quizJson: [
        {
          question: 'Where should every CoBuddy meetup take place?',
          options: ['Approved public venues only', 'Private residences', 'Any secluded location'],
          correctIndex: 0,
        },
      ],
    },
    {
      id: 'TRN-2',
      title: 'Professional Boundaries & Etiquette',
      audience: 'COMPANIONS',
      category: 'CONDUCT',
      contentUrl: 'https://cobuddy.club/training/etiquette',
      passPctReq: 80,
      active: true,
      publishStatus: 'PUBLISHED',
      titleI18n: { en: 'Professional Boundaries & Etiquette', hi: 'व्यावसायिक आचरण' },
      contentI18n: {
        en: 'Arrive on time, keep communication inside in-app chat, and maintain clear, platonic social boundaries throughout the session.',
      },
      quizJson: [
        {
          question:
            'Which communication channel protects both parties before and during a session?',
          options: ['In-app chat and masked calls', 'Personal phone exchange outside app'],
          correctIndex: 0,
        },
      ],
    },
    {
      id: 'TRN-3',
      title: 'Payouts, Passcodes & Cancellation Rules',
      audience: 'COMPANIONS',
      category: 'OPERATIONS',
      contentUrl: 'https://cobuddy.club/training/operations',
      passPctReq: 80,
      active: true,
      publishStatus: 'PUBLISHED',
      titleI18n: { en: 'Payouts, Passcodes & Cancellation Rules', hi: 'भुगतान और नियम' },
      contentI18n: {
        en: 'Verify the customer session code at meetup start so attendance and escrow release are recorded cleanly upon completion.',
      },
      quizJson: [
        {
          question: 'When should you enter the session passcode?',
          options: [
            'Together with the customer upon arrival at the public venue',
            'Before leaving home',
          ],
          correctIndex: 0,
        },
      ],
    },
  ];
  for (const mod of trainingModules) {
    await prisma.trainingModule.upsert({
      where: { id: mod.id },
      update: {},
      create: mod,
    });
  }

  console.log('Reference data initialized. Existing records and credentials were not changed.');
  console.log('Create the first administrator separately using npm run admin:bootstrap.');
}

main()
  .catch((err) => {
    console.error('Reference initialization failed:', err?.message || err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
