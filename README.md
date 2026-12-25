# CoBuddy Admin Operations Platform — Next.js & NestJS Monorepo

[![Next.js](https://img.shields.io/badge/Next.js-14.2-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![NestJS Version](https://img.shields.io/badge/NestJS-11.0.0-E0234E?style=flat-square&logo=nestjs)](https://nestjs.com/)
[![Prisma ORM](https://img.shields.io/badge/Prisma-7.9.1-2D3748?style=flat-square&logo=prisma)](https://www.prisma.io/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql)](https://www.postgresql.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4-38B2AC?style=flat-square&logo=tailwind-css)](https://tailwindcss.com/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![License](https://img.shields.io/badge/License-Proprietary-blue.svg?style=flat-square)](LICENSE)

The **CoBuddy Admin Platform** is the centralized mission-control portal and internal operations server for the CoBuddy ecosystem. Hosted as a unified monorepo, it contains both the **Next.js Web Frontend** (Operations Dashboard) and the **NestJS Operations Backend**. The platform provides full administrative control over user verification, companion applications, emergency SOS safety monitoring, content moderation, financial reconciliations, master data management, and automated S2S synchronization across all microservices.


### Current Android beta releases (Dec 25, 2026)

[Customer v1.0.79](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.79) · [Customer ARM64 APK](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/download/v1.0.79/CoBuddy-Customer_v1.0.79-arm64-v8a.apk) · [Companion v1.0.141](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.141) · [Companion ARM64 APK](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/download/v1.0.141/CoBuddy-Companion_v1.0.141-arm64-v8a.apk)

**Backend deployments:** [Customer c79e6b1](https://github.com/CoBuddyHQ/CobuddyCustomerBackend/actions/runs/51832626131) (live KYC review evidence + private media proxy + BYTEA backup + masked doc persistence + resubmission + customer-side 30m overlap guard), [Companion 6875bab](https://github.com/CoBuddyHQ/CoBuddyCompanionBackend/actions/runs/51832634071) (live review evidence + private media proxy + fresh live GPS distance fallback + `PUT /scheduled` opt-in + offline scheduled discovery + 24h/1h/15m reminder cron + quiet active-session alerts) and [Admin 2cb28b1](https://github.com/CoBuddyHQ/CoBuddy-Admin/actions/runs/51758894854) succeeded.

**QA status (Dec 26, 2026):** Customer signed release [51830597392](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/actions/runs/51830597392) (`8cb4711`, two-tab Book Now / Schedule Later switcher, 3/5/10 km radius pills, expand & scheduled CTAs, rounded distance privacy note, includes `v1.0.78` booking rules) and Companion signed release [51832648912](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/actions/runs/51832648912) (`86a90ff`, independent Schedule Later opt-in toggle + consented foreground live GPS heartbeat, includes `v1.0.140` Book Now / Scheduled rules copy) succeeded. Companion [PR #39](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/pull/39) is included in signed release [51780568372](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/actions/runs/51780568372); main TypeScript and 249/249 unit tests passed. Test-only [PR #40](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/pull/40) passed 251/251 tests, including the rendered category screen with mocked save/reload and retry. [Fresh API 35 x86_64 emulator smoke](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/actions/runs/51783592729) verified checksum, installation and launch without immediate app crash. Physical ARM64 phone, actual account login/category save/relogin and end-to-end KYC/payment remain unverified.

---

## Table of Contents

- [1. Monorepo Architecture & Cross-Service Topology](#1-monorepo-architecture--cross-service-topology)
- [2. Administrative Domains & Capabilities](#2-administrative-domains--capabilities)
- [3. Deep Technical System Design](#3-deep-technical-system-design)
  - [3.1 KYC Verification Queue & Decision Engine](#31-kyc-verification-queue--decision-engine)
  - [3.2 Server-to-Server (S2S) Internal Sync Protocol](#32-server-to-server-s2s-internal-sync-protocol)
  - [3.3 Role-Based Access Control (RBAC) & Staff Security](#33-role-based-access-control-rbac--staff-security)
  - [3.4 Master Data Bundle Distribution](#34-master-data-bundle-distribution)
- [4. Monorepo Layout & Directory Structure](#4-monorepo-layout--directory-structure)
- [5. Complete Admin API Reference](#5-complete-admin-api-reference)
- [6. Database Schema & Prisma Models](#6-database-schema--prisma-models)
- [7. Environment Configuration Matrix](#7-environment-configuration-matrix)
- [8. Local Setup & Docker Deployment](#8-local-setup--docker-deployment)
- [9. Testing & Quality Assurance](#9-testing--quality-assurance)

---

## 1. Monorepo Architecture & Cross-Service Topology

The Admin platform sits at the apex of the CoBuddy distributed system, aggregating live data from the Customer and Companion backends:

```mermaid
flowchart TD
    subgraph Browser["Operator Browser"]
        Staff["Operations & Compliance Staff"]
    end

    subgraph Frontend["Admin Frontend (Port 3000 / 43100)"]
        NextUI["Next.js 14 App Router (React 18 + Tailwind)"]
        AuthStore["Zustand Auth & Permission Store"]
        QueryClient["TanStack React Query Cache"]
    end

    subgraph Backend["Admin Backend (Port 4000 / 4400)"]
        APIGW["NestJS Gateway & AuthGuards"]
        SyncM["InternalSyncService (S2S Hub)"]
        KycM["VerificationService (Approve / Reject)"]
        SafetyM["SafetyOps & SOS Monitor"]
        FinanceM["Payout & Refund Ledger"]
        MasterM["MasterData Management"]
        PrismaA["Prisma ORM 7.x"]
    end

    subgraph Database["Admin Storage Layer"]
        ADB[("PostgreSQL 16<br/>cobuddy_admin")]
        ARedis[("Redis 7<br/>Session Cache")]
    end

    subgraph ExternalServices["Downstream Microservices"]
        CustBE["Customer Backend (Port 4002 / 4402)"]
        CompBE["Companion Backend (Port 4001 / 4401)"]
    end

    Staff --> NextUI
    NextUI --> AuthStore
    NextUI --> QueryClient
    QueryClient -->|REST API / HTTPS| APIGW

    APIGW --> SyncM
    APIGW --> KycM
    APIGW --> SafetyM
    APIGW --> FinanceM
    APIGW --> MasterM

    SyncM & KycM & SafetyM & FinanceM & MasterM --> PrismaA
    PrismaA --> ADB
    APIGW --> ARedis

    CustBE -->|POST /api/internal/verification/cases/sync| SyncM
    CompBE -->|POST /api/internal/companion-applications/sync| SyncM
    KycM -->|POST /api/v1/internal/verification-status| CustBE
    KycM -->|POST /api/v1/internal/application-status| CompBE
```

---

## 2. Administrative Domains & Capabilities

* **Verification & Trust**: Centralized KYC queue displaying submitted Aadhaar, PAN, DL, and Passport documents with selfie face comparisons. Provides one-click *Approve* and *Reject* actions with automated downstream S2S notification.
* **Companion Applications**: Full funnel tracking for companion applicants (submitted $\rightarrow$ under review $\rightarrow$ interview scheduled $\rightarrow$ approved/rejected).
* **Live SOS & Safety Operations**: Real-time map dashboard monitoring active emergency alerts, user GPS telemetry, and incident escalation notes.
* **Content & User Moderation**: Queue for user reports, chat room message inspections, review moderation, and account suspension / ban appeals.
* **Finance & Payouts**: Manual review and approval of companion withdrawal requests, platform commission reconciliation, and tax invoice generation.
* **Master Data Management**: Centralized configuration of active cities, operational areas, interest categories, spoken languages, ticket categories, incident types, and dispute reasons.
* **Promotions & Campaigns**: Authoring and publishing dynamic in-app announcements, promotional discounts, and city-targeted campaigns.

---

## 3. Deep Technical System Design

### 3.1 KYC Verification Queue & Decision Engine

```mermaid
sequenceDiagram
    autonumber
    actor Customer as Customer App
    participant CustBE as Customer Backend
    participant AdminBE as Admin Backend
    actor Operator as Compliance Operator
    participant AdminFE as Admin Frontend

    Customer->>CustBE: POST /kyc/document & /kyc/selfie
    CustBE->>AdminBE: POST /api/internal/verification/cases/sync (S2S)
    AdminBE->>AdminBE: Upsert VerificationCase (PENDING_MANUAL_REVIEW)
    Operator->>AdminFE: Navigate to /verification
    AdminFE->>AdminBE: GET /api/verification/cases?status=PENDING_MANUAL_REVIEW
    AdminBE-->>AdminFE: Return Pending KYC Cases
    Operator->>AdminFE: Inspect Documents & Click "Approve"
    AdminFE->>AdminBE: POST /api/verification/cases/:id/decision (APPROVED)
    AdminBE->>AdminBE: Update VerificationCase (APPROVED) & Customer (VERIFIED)
    AdminBE->>CustBE: POST /api/v1/internal/verification-status (status: approved)
    CustBE->>CustBE: Update Customer.kycStatus = 'verified'
    CustBE-->>Customer: Profile Updates to Verified (Green Checkmark)
```

### 3.2 Server-to-Server (S2S) Internal Sync Protocol

The Admin backend acts as the authoritative sink for multi-service entities. All S2S endpoints are housed in `InternalSyncController`:
* **Security Guard**: Incoming requests must pass the `InternalServiceGuard`, which validates `X-Internal-Service-Key` against `INTERNAL_SERVICE_SECRET`.
* **Idempotent Upserts**: Entity sync operations use composite unique keys or case references (e.g., `VC-CUSTOMER-<id>`) to safely tolerate duplicate webhook retries without creating orphan records.
* **Auditing**: Every synchronized case records an immutable event entry in `VerificationAuditEvent` or `AuditLog`.

### 3.3 Role-Based Access Control (RBAC) & Staff Security

The system implements 9 discrete staff roles with granular permission policies:
* `SUPER_ADMIN`: Unrestricted platform access, staff provisioning, and system configuration.
* `SAFETY_OPERATOR`: Access to SOS dashboard, geofence alerts, and incident escalation.
* `SUPPORT_AGENT` & `SUPPORT_LEAD`: Access to support tickets and user communication.
* `MODERATOR`: Access to user reports, review moderation, and bans.
* `FINANCE_ADMIN`: Access to payouts, transactions, and tax invoices.
* `CITY_OPS_MANAGER`: Scoped access to city launches and venue management.
* `LEGAL_ADMIN` & `HR_ADMIN`: Access to compliance policies and staff onboarding.

### 3.4 Master Data Bundle Distribution

Admin exposes a unified endpoint `/api/internal/master-data/bundle` that packages active cities, areas, interests, spoken languages, and system defaults. Downstream services consume this bundle during startup caching to ensure cross-service terminology alignment.

---

## 4. Monorepo Layout & Directory Structure

```text
CoBuddy-Admin/
├── cobuddy-frontend/              # Next.js 14 Operations Web Portal
│   ├── src/
│   │   ├── app/                   # App Router pages ((dashboard), login, etc.)
│   │   │   ├── (dashboard)/
│   │   │   │   ├── verification/  # Verification Queue & Settings
│   │   │   │   ├── companions/    # Companion applications & directory
│   │   │   │   ├── customers/     # Customer management & bans
│   │   │   │   ├── safety/        # Live SOS & Geofence alerts
│   │   │   │   ├── moderation/    # Reports, chats, reviews
│   │   │   │   ├── finance/       # Payouts, refunds, invoices
│   │   │   │   └── system/        # Master data management & audits
│   │   │   └── login/             # Staff authentication
│   │   ├── components/            # UI library (Table, Modal, Badge, Sidebar)
│   │   ├── lib/                   # Axios client & permission helpers
│   │   ├── modules/               # Domain-specific React Query hooks & views
│   │   └── store/                 # Zustand stores (authStore, uiStore)
│   ├── package.json               # Frontend dependencies
│   └── tsconfig.json              # TypeScript configuration
├── cobuddy-backend/               # NestJS Operations Server
│   ├── prisma/
│   │   ├── schema.prisma          # 73 relational models
│   │   └── seed.ts                # Bootstrap super admin seeds
│   ├── src/
│   │   ├── common/                # Guards, interceptors, filters
│   │   ├── modules/
│   │   │   ├── auth/              # Staff login, 2FA, password resets
│   │   │   ├── verification/      # Verification case decisions & audit
│   │   │   ├── companions/        # Application vetting & interviews
│   │   │   ├── customers/         # Customer profiles & bans
│   │   │   ├── internal-sync/     # S2S receiver for Bookings, KYC, SOS
│   │   │   ├── safety/            # Real-time SOS alerts & geofencing
│   │   │   ├── finance/           # Payout approvals & reconciliations
│   │   │   ├── marketing/         # Announcements & campaigns
│   │   │   ├── master-data/       # Dynamic master data catalogs
│   │   │   └── employees/         # Staff directory & RBAC
│   │   ├── app.module.ts          # Root backend module
│   │   └── main.ts                # Backend bootstrap
│   ├── package.json               # Backend dependencies
│   └── tsconfig.json              # Backend TypeScript settings
├── docker-compose.yml             # Orchestration for Admin DB, Redis, FE, BE
├── package.json                   # Root workspace scripts
└── README.md                      # This documentation
```

---

## 5. Complete Admin API Reference

All backend routes are prefixed with `/api`.

### 5.1 Staff Auth (`/auth`)
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/auth/login` | Public | Staff email/password authentication |
| `POST` | `/auth/verify-2fa` | Public | Validates 2FA TOTP code |
| `POST` | `/auth/refresh` | Public | Refreshes staff session access token |
| `POST` | `/auth/logout` | Authenticated | Terminates staff session |

### 5.2 Verification Queue (`/verification`)
| Method | Endpoint | Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/verification/cases` | `verification` | Lists pending and reviewed KYC cases |
| `GET` | `/verification/cases/:id` | `verification` | Fetches full document preview dossier |
| `POST` | `/verification/cases/:id/decision` | `verification` | Approves or rejects applicant KYC |
| `GET` | `/verification/thresholds` | `verification` | Automation score thresholds |

### 5.3 Internal S2S Sync Hub (`/internal`)
*Protected by `X-Internal-Service-Key`.*
| Method | Endpoint | Source | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/internal/verification/cases/sync` | Customer / Companion | Ingests new KYC dossier for review |
| `POST` | `/internal/companion-applications/sync`| Companion | Ingests companion onboarding application |
| `POST` | `/internal/bookings/sync` | Customer / Companion | Synchronizes booking lifecycle records |
| `POST` | `/internal/sos/sync` | Customer / Companion | Real-time dispatch of emergency SOS alerts |
| `GET` | `/internal/master-data/bundle` | Customer / Companion | Distributes active platform master data |

---

## 6. Database Schema & Prisma Models

The Admin database contains **73 relational tables** covering enterprise operations:

* **Identity & Verification**: `StaffEmployee`, `StaffSession`, `VerificationCase`, `VerificationAuditEvent`, `VerificationThreshold`.
* **Mirrors**: `Customer`, `Companion`, `CompanionApplication`, `Booking`, `Review`.
* **Safety & Security**: `SOSAlert`, `SafetyIncident`, `GeofenceZone`, `GeofenceAlertEvent`, `UserBan`, `UserBanAppeal`.
* **Finance**: `Payout`, `Refund`, `TaxInvoice`, `ReconciliationRecord`, `Wallet`, `WalletTransaction`.
* **Master Data**: `City`, `Area`, `Interest`, `SpokenLanguage`, `AppLanguage`, `TicketCategory`, `IncidentType`, `DisputeReason`, `CancellationReason`, `PlaceTypeConfig`, `SessionDurationOption`.

---

## 7. Environment Configuration Matrix

### Backend Configuration (`cobuddy-backend/.env`)
```env
NODE_ENV=development
PORT=4000
DATABASE_URL=postgresql://cobuddy:local-audit-placeholder-not-a-secret-20261018@localhost:45430/cobuddy_admin?schema=public
REDIS_HOST=localhost
REDIS_PORT=46370
JWT_SECRET=local-admin-jwt-secret-min-32-chars
INTERNAL_SERVICE_SECRET=local-audit-placeholder-not-a-secret-20261018
CUSTOMER_API_URL=http://localhost:4402
COMPANION_API_URL=http://localhost:4401
```

### Frontend Configuration (`cobuddy-frontend/.env.local`)
```env
NEXT_PUBLIC_API_URL=http://localhost:4400/api
PORT=3000
```

---

## 8. Local Setup & Docker Deployment

### Native Setup

1. **Start Backend**:
   ```bash
   cd cobuddy-backend
   npm install
   npx prisma migrate dev
   npm run start:dev
   ```

2. **Start Frontend**:
   ```bash
   cd ../cobuddy-frontend
   npm install
   npm run dev
   ```
   Access the dashboard at `http://localhost:3000`.

### Docker Orchestration
```bash
docker compose up -d cobuddy-audit-performance-admin-backend-1 cobuddy-audit-performance-admin-frontend-1
```
* **Admin Frontend**: `http://localhost:43100` (or `http://localhost:3100`)
* **Admin Backend API**: `http://localhost:4400/api`
* **Swagger API Docs**: `http://localhost:4400/api/docs`

---

## 9. Testing & Quality Assurance

```bash
# Run backend tests (490 tests passing)
cd cobuddy-backend && npm test

# Run frontend unit tests
cd ../cobuddy-frontend && npm test
```
* **Current Status**: **PR #9 merged to `main` (`a0b0154`)** — Admin Backend deploy & Verify CI checks succeeded.

---

## 10. Current Azure Deployment (December 2026)

* **Azure Admin API**: `https://cobuddy-admin-api-avinash-dsa3bqfpeggfe8d0.indiasouthcentral-01.azurewebsites.net/api`
* **Paired Backends**:
  * Customer API: `https://cobuddy-customer-api-avinash-gshhhhfbdrf2dab4.indiasouthcentral-01.azurewebsites.net`
  * Companion API: `https://cobuddy-companion-api-avinash-huhdawdkgjhedsgy.indiasouthcentral-01.azurewebsites.net`
* **Admin Frontend (`cobuddy-frontend`)**: Set `NEXT_PUBLIC_API_URL` to the HTTPS Admin API URL ending in `/api` when deploying to Vercel.

---

## 11. December 17, 2026 Update — Events Banner, Click Safety, Login & KYC Queue

* **Events Page (`discovery/events`)**: Now renders uploaded `imageUrl` banners with error fallback, adds a Banner Image URL input + live preview in Create Event, prevents duplicate toggle requests by disabling the button and showing `Updating...` while pending, and connects all dialog labels with `htmlFor`/`id`.
* **Login Mobile UX (`/login`)**: Enlarged touch targets for `Forgot password?` (`min-h-[44px]`), `Sign In` / `Verify & Sign In` (`min-h-[48px]`), and `Use another account` (`min-h-[44px]`).
* **KYC Queue (`VerificationQueueTable`)**: Added a dedicated `Reason / Next Action` column explaining exact missing/failed checks and reviewer next steps.
* **Privacy & Internal Sync**: Updated evidence privacy mask (`EvidenceViewer`) and internal sync alignment (`internal-sync.service.ts`).

---

## 12. December 20, 2026 Update — KoBuddy Admin Branding, KYC Sync & Evidence Guards (`a6cc6bb`)

* **KoBuddy Admin Display Rebrand (`a6cc6bb`)**: Updated web UI display titles (`layout.tsx`, `Sidebar.tsx`, `login/page.tsx`) to **KoBuddy Admin** / **KoBuddy Admin Panel** while keeping routes, API hosts, and repo identifiers unchanged.
* **Awaited Downstream KYC Decisions (`6947875`)**: `companion-applications.service.ts` (`approve`/`reject`) and `verification.service.ts` now `await` S2S `verification-decision` calls, verify `res.ok`, log warnings on failure, and return sync confirmation flags.
* **Verification & Reconciliation UI Hardening**: `EvidenceViewer.tsx` guards against `'pending'` / non-URL placeholder images (and hides `Reveal` when no real selfie URL exists). Financial reconciliation replaces fake `₹0` missing gateway amounts with `'Pending'`, adds a `Difference / Fee` column, empty state, and `disabled` lock while updating.
* **Prettier CI & Verification**: Formatting fixed (`0cb6593`), Verify CI green (`50615875827`), Admin Backend deployed (`50615064812`), frontend unit tests **39/39 PASS**, backend KYC/verification tests **4/4 suites (63/63 PASS)**.
* **Paired Apps**: [KoBuddy Customer v1.0.42](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.42) · [KoBuddy Companion v1.0.92](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.92) · [Org README](https://github.com/CoBuddyHQ/.github).

---

## 13. December 21, 2026 Update — Cross-Repo Sync & Doc Alignment

* **Docs Only**: No Admin code changes in this batch; aligned paired app links (`Customer v1.0.42`, `Companion v1.0.92`) with the Dec 21 validation audit, KYC card polish, Gallery multi-select, and Cashfree Bank Sync V2 pushes across the other KoBuddy repositories.
* **Pending External Investigation**: Historical intermittent `"Error 403 - Forbidden"` HTML banner in Companion Applications / Verification Queue had 0 matches in Admin frontend/backend source and awaits an authorized live network trace.
* **Dec 21 Companion OTP Sync**: Companion app updated to forward MSG91 `invisibleVerified` tokens for server-side `/otp/widget/verify`; Azure Customer/Companion backends deployed (`50673502550`, `50673512985`).

---

## 14. December 21, 2026 (Batch 2) — Control Center Dashboard, Command Palette, Sidebar Badges & Directory UX

* **KoBuddy Admin Control Center (`/` — `src/app/(dashboard)/page.tsx`)**: Replaced blind `redirect('/verification')` (`src/app/page.tsx` removed) with a role-aware dashboard displaying live Pending Action Queue KPI cards, plain-English workflow shortcuts, and a transparent **Live Two-Way vs Partial Sync vs Pending Setup** status matrix.
* **Working Quick Search (`Ctrl/Cmd+K`) & Sidebar Badges**: Added `CommandPalette.tsx` backed by shared `src/lib/navigation/adminMenu.ts` (wiring the dead `TopBar` search button); added live numeric pending badges (`Live SOS`, `Verification Queue`, `Tickets`, `SLA`) and `KB` mini-logo to `Sidebar.tsx` reusing `useStaffNotifications`.
* **Permission & Directory Upgrades**: Fixed broken permission keys on `operations/active-sessions` (`active-sessions`) and `safety/live-sessions` (`live-sessions`, `active-sessions`); upgraded `customers` and `companions` pages with search, status filter chips, confirmation `Dialog` before Suspend/Restore, RBAC guard on Companions, and clean loading/retry states.
* **Admin Backend (`sync-verification-case.dto.ts`)**: Made `idDocumentUrl` optional so DigiLocker-verified Companions without document image URLs sync into the Admin Verification Queue cleanly.
* **Verification**: Frontend `next typegen` (`0`), `tsc --noEmit` (`0`), `eslint --max-warnings=0` (`0`), `prettier --check .` (`0`), `test:frontend` (**39/39 PASS**); Backend `tsc --noEmit` (`0`), `internal-sync` Jest (**1/1 suite, 14/14 PASS**); Backend deploy `50679563566` (**success**). Published apps: [Customer v1.0.44](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.44) · [Companion v1.0.99](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.99) (run `50729446166` **success**). Open PR [#11](https://github.com/CoBuddyHQ/CoBuddy-Admin/pull/11) passes GitHub `Verify` (Vercel preview failed; branding merge review pending).


---

## 15. December 21, 2026 (Batch 3) — Cross-Repo Sync (PR #11 Merged, v1.0.49 / v1.0.103)

* **Docs Only**: Synced Admin docs with merged **PR #11** (`feat/mobile-operations-inbox` — Role-Based Request Inbox + 275-screen guide + moderation/appeal/campaign guards) and published ABI-split APKs: [Customer v1.0.49](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.49) (run `50742995620` **success**, ARM64 `44.71 MB` / x86_64 `49.22 MB` / Universal `130.81 MB`) · [Companion v1.0.103](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.103) (run `50743017463` **success**, ARM64 `47.32 MB` / x86_64 `51.67 MB` / Universal `135.24 MB`).
* **Paired Mobile/Backend Batch 3 Releases**: Full-app live Dark/Light theme, `FLAG_SECURE` screenshot blocking removed, Biometric App Lock fixes, reorganized Settings, and `CallForegroundService` + Bluetooth/earpiece/WebRTC calling fixes live across mobile & Azure backend deploys (`50742969401`, `50742977870`). *(Note: `Sidebar.tsx` currently shows `CB / CoBuddy Admin` after PR #11 merge.)*

---

## 16. December 21, 2026 (Batch 4) — Cross-Repo Sync (v1.0.50 / v1.0.104)

* **Docs Only**: Synced Admin docs with published ABI-split APKs: [Customer v1.0.50](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.50) (run `50750774625` **success**, ARM64 `44.74 MB` / x86_64 `49.25 MB` / Universal `130.84 MB`) · [Companion v1.0.104](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.104) (run `50750786933` **success**, ARM64 `47.36 MB` / x86_64 `51.71 MB` / Universal `135.29 MB`).
* **Paired Mobile/Backend Batch 4 Releases**: Companion media origin & avatar fixes, multi-device session revocation (`ActiveSessionsScreen`), chat delivered/read blue ticks + edit/unsend, WebRTC audio race & FGS crash fixes + notification Return-to-Call, redesigned Companion calling UI/UX, **Video Calling**, Companion `AppPermissionsScreen`, and caching/DB-index/polling latency optimizations across mobile & Azure backend deploys (`50751176518`, `50751186666`).

---

## 17. December 21, 2026 (Batch 4.1) — Cross-Repo Sync (v1.0.51 / v1.0.105, Video Calling Removed)

* **Docs Only**: Synced Admin docs with audio-only releases [Customer v1.0.51](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.51) (run `50755154072` **success**, ARM64 `44.73 MB` / x86_64 `49.23 MB` / Universal `130.83 MB`) · [Companion v1.0.105](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.105) (run `50755164094` **success**, ARM64 `47.35 MB` / x86_64 `51.70 MB` / Universal `135.27 MB`) · Azure backend deploys `50755133894`, `50755142639` (**success**).

---

## 18. December 24, 2026 (Batch 5) — Cross-Repo Sync (v1.0.52 / v1.0.106)

* **Docs Only**: Synced Admin docs with [Customer v1.0.52](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.52) (run `51619659265` **success**, ARM64 `44.72 MB` / x86_64 `49.23 MB` / Universal `130.83 MB`) · [Companion v1.0.106](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.106) (run `51619672184` **success**, ARM64 `47.36 MB` / x86_64 `51.70 MB` / Universal `135.28 MB`) · Azure deploys `51620590339` (Customer BE) and `51620858805` (Companion BE).

---

## 19. December 25, 2026 (Batch 6 Deployed) — Cross-Repo Sync (v1.0.53 / v1.0.107)

* **Deployed**: Merge `7b364bd`, Azure Admin Backend deploy `51645844493` (**success**, `/api/health` HTTP `200`). Synced with [Customer v1.0.53](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.53) (run `51645620786`, ARM64 `45.29 MB` / x86_64 `49.80 MB` / Universal `131.40 MB`) · [Companion v1.0.107](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.107) (run `51645487797`, ARM64 `47.42 MB` / x86_64 `51.76 MB` / Universal `135.34 MB`) · Azure deploys `51645392901` (Customer BE) and `51645418643` (Companion BE).

### Live Map RBAC, Audit Logging, Polyline & Retention

* **Admin Backend (`operations-api.controller.ts`, `safety-api.controller.ts`, `operations-api.service.ts`)**: Added `@AuditLog` on all live-location/SOS/session-audit/geofence `GET` routes (coordinates redacted automatically) and `pruneExpiredLocationPings(retentionDays = 30)` retention helper.
* **Admin Frontend (`live-map/api.ts`, `BookingGoogleMap.tsx`, `SosGoogleMap.tsx`, `live-map/page.tsx`)**: Fixed East India longitude `>90°` validation bug, added in-page `hasPermission(..., "live-map")` RBAC guard, search/status/GPS-state filters, `google.maps.Polyline` route connector, `google.maps.Circle` accuracy halo, distinct venue pin, and OSM/quota fallback banners.
* **Verification**: Admin BE `live-location.spec.ts` + `nest build` **PASS**; Admin FE `typecheck` + **39/39** contract tests **PASS**. Released to `main` (Batch 6).


---

## 20. December 25, 2026 (Batch 7) — Cross-Repo Sync (v1.0.54 / v1.0.115)

* **Docs Only**: Synced Admin docs with [Customer v1.0.54](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.54) (`23cd387`, run `51656994577` **success**, ARM64 `56.39 MB` / x86_64 `61.82 MB` / Universal `162.29 MB`) · [Companion v1.0.115](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.115) (`e93c997`, run `51660167360` **success**, ARM64 `58.00 MB` / x86_64 `63.27 MB` / Universal `165.64 MB`) · Azure deploys `51656971307` (Customer BE `ceb1673`) and `51656980860` (Companion BE `bdff811`). Admin Backend stays on `7b364bd` (deploy `51645844493`).

---

## 21. December 24, 2026 (Released) — Customer Credits Controls & Refund Audit Accuracy

* **Admin Backend (`cobuddy-backend/src/modules/customers/customers.service.ts`)**: Disabled arbitrary manual wallet edits (`POST /api/customers/:id/adjust-wallet`) unconditionally with `403 Forbidden`, preserving `@AuditLog` on the controller so attempted calls stay audited.
* **Admin Frontend (`refunds/hooks/useRefunds.ts`, `refunds/api.ts`, `refunds/types.ts`, `financial/refunds/page.tsx`, `customers/types.ts`, `customers/api.ts`, `customers/[id]/page.tsx`)**: Fixed shared fake refund toast (distinct messages for `APPROVE`, `REJECT`, `PROCESS` + `onError` toast surfacing real server `503` failures); updated customer wallet tab to **CoBuddy Credits (Booking-Only)** noting withdrawals & manual balance edits are disabled and added **Category / Reference / Balance After / Audit Note** columns; added **Destination / Audit** column (`Original Payment Method` vs `CoBuddy Credits`, `gatewayRefundId`) on `/financial/refunds`.
* **Verification**: Admin BE Jest **2/2 suites (4/4 tests) PASS**, `nest build` exit `0`; Admin FE `typecheck` exit `0`, `test:frontend` **39/39 PASS**. Released to `main` (Batch 6); Companion Earnings withdrawal untouched.

### Authoritative Session Extension Lifecycle & Cross-App Timer Sync

- **Root Cause Fixed (Released Dec 25, 2026)**: Removed direct unverified `extendSession` bypasses and immediate local timer increments on both mobile apps. Fixed Customer `sessionClock.ts` double-counting `extensionMinutes` when `endsAt` is present.
- **Approval + Payment-Gated Flow**: Customer requests quote (`POST /sessions/:id/extensions/quote`) → creates `PENDING` extension (`POST /sessions/:id/extensions`, timer unchanged) → Companion receives real-time `session:extension_requested` modal/notification with **Accept / Decline** + expiry countdown → Customer pays via verified **Razorpay Checkout** (`EXT:<extId>`) or isolated **CoBuddy Credits** bucket → Only upon verified settlement does one authoritative server `endsAt` timestamp update and broadcast (`session:updated` + `serverTime`) to Customer, Companion, and Admin (`EXTENDED` with updated `endTime`, `durationMins`, and amounts).
- **Clock-Skew Sync & Recovery**: Both apps compute remaining time from `endsAt` + `serverTime` offset, recover open requests on `AppState` resume/reconnect/polling, and auto-expire open requests when a session ends or cancels.


---

## 22. December 25, 2026 (Batches 8–12) — Presence Sync Compatibility, Zero Prod Audit Vulns & v1.0.57 / v1.0.119

* **Deployed**: Admin `8ef4522` (`51734161851` deploy + `51734161808` Verify **success**). Both `cobuddy-backend` and `cobuddy-frontend` report `0` vulnerabilities under `npm audit --omit=dev`.
* **Changes**: `internal-sync.service.ts:syncCompanion` accepts `id || companionId` and acknowledges optional presence payloads without HTTP `400`; upgraded `resend`, `axios`, and `es-toolkit`.
* **Paired Releases**: [Customer v1.0.57](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.57) (run `51734181268`, ARM64 `56.39 MB` / x86_64 `61.82 MB` / Universal `162.29 MB`) · [Companion v1.0.119](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.119) (run `51734191096`, ARM64 `58.02 MB` / x86_64 `63.29 MB` / Universal `165.65 MB`) · Azure deploys `51734873387` (Customer BE `4fa559b`) and `51736797018` (Companion BE `82d574f`).


---

## 23. December 25, 2026 (Batches 13–14) — Cross-Repo Sync (v1.0.58 / v1.0.120)

* **Paired Releases**: [Customer v1.0.58](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.58) (run `51738982281`, ARM64 `56.41 MB` / x86_64 `61.83 MB` / Universal `162.31 MB`) · [Companion v1.0.120](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.120) (run `51738993969`, ARM64 `58.02 MB` / x86_64 `63.29 MB` / Universal `165.65 MB`).
* **Backend Sync**: Customer BE `5d6648a` (cancel CAS) + Batch 14 durable 5-min refund/delayed-capture reconciliation cron; Companion BE `82d574f` (private DB selfie read + typed draft/emergency DTOs).


---

## 24. December 25, 2026 (Batch 15) — Companion Presence Persistence & v1.0.59 / v1.0.121

* **Deployed & Verified**: `a31bed1` / `49d767e` (deploy `51742546920` **success**, full `Verify` `51743100860` **success** incl. `prisma:migrate-deploy`, `test:unit`, `test:api`, `test:live`, both Playwright suites, and `npm audit --omit=dev`).
* **Changes**: Added `isOnline`, `isAvailable`, `presenceReason`, `presenceUpdatedAt` to `Companion` model + additive migration `20261225121500_add_companion_presence_fields`; fixed `id: companionId` on mirror creation; ordered idempotent `updateMany` presence guard rejecting stale out-of-order updates.
* **Paired Releases**: [Customer v1.0.59](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.59) · [Companion v1.0.121](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.121).

---

## 25. December 25, 2026 (Batch 16 + 13:14 Admin Deep QA & UI Upgrade)

* **Profile Change Review Workflow (`2ba1598`, `5125e35`)**: Added `ProfileChangeRequest` (`20261225140000_add_profile_change_requests`), `POST /api/internal/profile-change-requests/sync`, `GET/POST /api/verification/profile-changes` (`cityScopeIds`, `@AuditLog`, atomic CAS, S2S callbacks), and `ProfileChangesPanel` tab in `/verification`.
* **P0 Backend Hardening**: Added durable `AdminSyncOutbox` (`20261225150000_add_admin_sync_outbox`) with strict `res.ok` checks, exponential retry worker, and `GET /api/system/outbox` + `POST /api/system/outbox/:id/retry`; removed **all** hardcoded `INTERNAL_SERVICE_SECRET` fallbacks; blocked direct local `updateVerificationStatus` overrides (`ConflictException` directing to `/verification`); added strict `SyncCustomerDto` & `SyncCompanionDto` allowlists (zero `@Body() any` in `internal-sync.controller.ts`); returned `meta: { syncStatus, syncError, outboxId }` through `TransformInterceptor`.
* **P1 Presence, Pagination & Live Sync Health**: Exposed `isOnline`/`isAvailable`/`presenceReason`/`presenceUpdatedAt` + derived `effectivePresence` (30-min stale threshold) in `COMPANION_PUBLIC_SELECT` and `GET /api/companions`; upgraded Companion & Customer directories to server-side search/filter/pagination with explicit error + Retry states; replaced static Control Center sync table with live `GET /api/system/sync-status` probes.
* **UI Upgrade**: Refined CoBuddy navy/gold light & dark tokens (`globals.css`), collapsible searchable `Sidebar` + mobile slide-over drawer (`390px`), 3-mode **Light / Dark / System** theme switcher (`TopBar`), sticky table headers, independent detail-tab error/retry states, and explicit disabled settlement safeguard banners on `/financial/payouts` & `/financial/refunds`.
* **Paired Releases**: [Customer v1.0.67](https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/tag/v1.0.67) (`51766590578`, ARM64 `56.59 MB` / x86_64 `62.01 MB` / Universal `162.49 MB`) · [Companion v1.0.127](https://github.com/CoBuddyHQ/CoBuddyCompanion-Integration/releases/tag/v1.0.127) (`51765731286`, ARM64 `58.03 MB` / x86_64 `63.30 MB` / Universal `165.66 MB`) · Backends: Customer BE `25ccdde` (fail-closed refunds), Companion BE `2b13a2b` (free Razorpay IFSC lookup + fail-closed bank verify + MSG91 env fix).
