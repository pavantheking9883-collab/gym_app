import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ConfigurableEmailProvider, EMAIL_PROVIDER_TOKEN } from '../infra/email.provider';
import { MEDIA_STORAGE_PROVIDER_TOKEN, S3StorageService } from '../infra/storage.service';
import {
  PublicRegistrationController,
  RegistrationAdminController,
} from './identity/registration/registration-approval.controller';
import { RegistrationApprovalService } from './identity/registration/registration-approval.service';
import { PrismaService } from '../infra/prisma.service';
import { RedisService } from '../infra/redis.service';
import { WorkoutMediaStorageService } from './workouts/workout-storage.service';
import { ExercisesService } from './workouts/exercises.service';
import { ExercisesController } from './workouts/exercises.controller';
import { WorkoutAuthorizationPolicy } from './workouts/workout-authorization.policy';
import { WorkoutSchedulesController } from './workouts/workout-schedules.controller';
import { WorkoutSchedulesService } from './workouts/workout-schedules.service';
import { MembershipsController } from './memberships/memberships.controller';
import { MembershipsService } from './memberships/memberships.service';
import { AttendanceController } from './attendance/attendance.controller';
import { AttendanceService } from './attendance/attendance.service';
import { BillingController } from './billing/billing.controller';
import { BillingService } from './billing/billing.service';
import { AccountSecurityService } from './identity/account-security.service';
import { PasswordHashService } from './identity/crypto/password-hash.service';
import { JwtAuthGuard } from './identity/guards/jwt-auth.guard';
import { MfaGuard } from './identity/guards/mfa.guard';
import { PermissionsGuard } from './identity/guards/permissions.guard';
import { RolesGuard } from './identity/guards/roles.guard';
import { IdentityResolutionService } from './identity/identity-resolution.service';
import { MfaController } from './identity/mfa/mfa.controller';
import { MfaService } from './identity/mfa/mfa.service';
import { MfaVerifierService } from './identity/mfa/mfa-verifier.service';
import { OwnerMfaRecoveryController } from './identity/mfa/owner-mfa-recovery.controller';
import { OwnerMfaRecoveryService } from './identity/mfa/owner-mfa-recovery.service';
import { SecurityNotificationService } from './identity/mfa/security-notification.service';
import { TotpCryptoService } from './identity/mfa/totp-crypto.service';
import { MockOtpProvider } from './identity/otp/mock-otp.provider';
import { OtpAuthController } from './identity/otp/otp-auth.controller';
import { OtpAuthService } from './identity/otp/otp-auth.service';
import {
  OTP_CHALLENGE_STORE_TOKEN,
  RedisOtpChallengeStore,
} from './identity/otp/otp-challenge.store';
import { OTP_PROVIDER_TOKEN } from './identity/otp/otp-provider.interface';
import { OtpRateLimiterService } from './identity/otp/otp-rate-limiter.service';
import { RbacAuthorizationService } from './identity/rbac/rbac-authorization.service';
import { RbacController } from './identity/rbac/rbac.controller';
import { RbacService } from './identity/rbac/rbac.service';
import { SessionController } from './identity/sessions/session.controller';
import { SessionService } from './identity/sessions/session.service';
import { StaffAuthController } from './identity/staff/staff-auth.controller';
import { StaffAuthService } from './identity/staff/staff-auth.service';
import { JwtTokenService } from './identity/tokens/jwt-token.service';
import { MemberCodeAllocationService } from './members/member-code-allocation.service';
import { MemberLifecycleService } from './members/member-lifecycle.service';
import { MembersAdminController } from './members/members-admin.controller';
import { MembersAdminService } from './members/members-admin.service';
import { MembersSelfController } from './members/members-self.controller';
import { MembersService } from './members/members.service';
import { TrainerAssignmentsService } from './members/trainer-assignments.service';
import { TrainersController } from './members/trainers.controller';

// M2-B1/B2/B3/B4 Identity, OTP, Staff Auth, MFA, Owner MFA Recovery & Rotating Refresh Sessions.
@Module({
  imports: [ConfigModule],
  controllers: [
    OtpAuthController,
    SessionController,
    StaffAuthController,
    MfaController,
    OwnerMfaRecoveryController,
    RbacController,
    MembersSelfController,
    MembersAdminController,
    TrainersController,
    PublicRegistrationController,
    RegistrationAdminController,
  ],
  providers: [
    PrismaService,
    RedisService,
    MockOtpProvider,
    RedisOtpChallengeStore,
    OtpRateLimiterService,
    IdentityResolutionService,
    JwtTokenService,
    JwtAuthGuard,
    MfaGuard,
    RolesGuard,
    PermissionsGuard,
    RbacAuthorizationService,
    RbacService,
    PasswordHashService,
    TotpCryptoService,
    MfaVerifierService,
    SecurityNotificationService,
    AccountSecurityService,
    SessionService,
    OtpAuthService,
    StaffAuthService,
    MfaService,
    OwnerMfaRecoveryService,
    MemberCodeAllocationService,
    MembersService,
    MembersAdminService,
    MemberLifecycleService,
    TrainerAssignmentsService,
    ConfigurableEmailProvider,
    {
      provide: EMAIL_PROVIDER_TOKEN,
      useExisting: ConfigurableEmailProvider,
    },
    RegistrationApprovalService,
    {
      provide: OTP_PROVIDER_TOKEN,
      inject: [ConfigService, MockOtpProvider],
      useFactory: (configService: ConfigService, mockProvider: MockOtpProvider) => {
        const mode = configService.get<string>('OTP_PROVIDER_MODE', 'mock');
        const nodeEnv = configService.get<string>('NODE_ENV', 'development');
        if (nodeEnv === 'production' && mode === 'mock') {
          throw new Error('OTP_PROVIDER_MODE=mock is prohibited in production');
        }
        return mockProvider;
      },
    },
    {
      provide: OTP_CHALLENGE_STORE_TOKEN,
      useExisting: RedisOtpChallengeStore,
    },
  ],
  exports: [
    OTP_PROVIDER_TOKEN,
    OTP_CHALLENGE_STORE_TOKEN,
    PrismaService,
    RedisService,
    JwtTokenService,
    JwtAuthGuard,
    MfaGuard,
    RolesGuard,
    PermissionsGuard,
    RbacAuthorizationService,
    RbacService,
    PasswordHashService,
    TotpCryptoService,
    MfaVerifierService,
    SecurityNotificationService,
    AccountSecurityService,
    SessionService,
    EMAIL_PROVIDER_TOKEN,
    RegistrationApprovalService,
  ],
})
export class IdentityModule {}

@Module({})
export class TenancyModule {}

@Module({
  imports: [ConfigModule, IdentityModule],
  controllers: [MembershipsController],
  providers: [PrismaService, MembershipsService],
  exports: [MembershipsService],
})
export class MembershipModule {}

@Module({
  imports: [ConfigModule, IdentityModule, MembershipModule],
  controllers: [BillingController],
  providers: [PrismaService, BillingService],
  exports: [BillingService],
})
export class BillingModule {}

@Module({
  imports: [ConfigModule, IdentityModule],
  controllers: [AttendanceController],
  providers: [PrismaService, AttendanceService],
  exports: [AttendanceService],
})
export class AttendanceModule {}

@Module({
  imports: [ConfigModule, IdentityModule],
  controllers: [ExercisesController, WorkoutSchedulesController],
  providers: [
    PrismaService,
    S3StorageService,
    {
      provide: MEDIA_STORAGE_PROVIDER_TOKEN,
      useExisting: S3StorageService,
    },
    WorkoutMediaStorageService,
    ExercisesService,
    WorkoutAuthorizationPolicy,
    WorkoutSchedulesService,
  ],
  exports: [
    MEDIA_STORAGE_PROVIDER_TOKEN,
    WorkoutMediaStorageService,
    ExercisesService,
    WorkoutAuthorizationPolicy,
    WorkoutSchedulesService,
  ],
})
export class WorkoutModule {}

@Module({})
export class NutritionModule {}

@Module({})
export class TrackersModule {}

@Module({})
export class EngagementModule {}

@Module({})
export class CommunicationModule {}

@Module({})
export class SafetyModule {}

@Module({})
export class ReportingModule {}

@Module({})
export class AuditModule {}

@Module({
  imports: [
    IdentityModule,
    TenancyModule,
    MembershipModule,
    BillingModule,
    AttendanceModule,
    WorkoutModule,
    NutritionModule,
    TrackersModule,
    EngagementModule,
    CommunicationModule,
    SafetyModule,
    ReportingModule,
    AuditModule,
  ],
})
export class DomainBoundariesModule {}
