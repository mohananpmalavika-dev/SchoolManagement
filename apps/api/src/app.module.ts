import { BullModule } from '@nestjs/bull';
import { Module, MiddlewareConsumer, NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { PortalScopeGuard } from './common/guards/portal-scope.guard';
import { RequestOriginGuard } from './common/guards/request-origin.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { OfflineWriteInterceptor } from './common/interceptors/offline-write.interceptor';
import { TenantResolutionMiddleware } from './common/middleware/tenant-resolution.middleware';
import { RedisThrottlerStorage } from './common/services/redis-throttler.storage';
import { RedisService } from './common/services/redis.service';
import { EncryptionUtil } from './common/utils/encryption.util';
import { validateEnvironment } from './config/environment';
import { DatabaseModule } from './database/database.module';
import { TenantService } from './database/tenant.service';
import { ActivityFeedModule } from './modules/activity-feed/activity-feed.module';
import { AdvancedAnalyticsModule } from './modules/advanced-analytics/advanced-analytics.module';
import { AttendanceModule } from './modules/attendance/attendance.module';
import { AuthModule } from './modules/auth/auth.module';
import { BackupModule } from './modules/backup/backup.module';
import { BehaviorModule } from './modules/behavior/behavior.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { CampusModule } from './modules/campus/campus.module';
import { CertificatesModule } from './modules/certificates/certificates.module';
import { ChatModule } from './modules/chat/chat.module';
import { CommunicationsModule } from './modules/communications/communications.module';
import { ExaminationsModule } from './modules/examinations/examinations.module';
import { FeesModule } from './modules/fees/fees.module';
import { FinanceModule } from './modules/finance/finance.module';
import { GovernmentModule } from './modules/government/government.module';
import { GuardiansModule } from './modules/guardians/guardians.module';
import { HomeworkModule } from './modules/homework/homework.module';
import { HrmsModule } from './modules/hrms/hrms.module';
import { InstitutionsModule } from './modules/institutions/institutions.module';
import { MediaModule } from './modules/media/media.module';
import { OperationsModule } from './modules/operations/operations.module';
import { ParentEngagementNotificationsModule } from './modules/parent-engagement-notifications/parent-engagement-notifications.module';
import { ParentPortalModule } from './modules/parent-portal/parent-portal.module';
import { PaymentsGatewayModule } from './modules/payments-gateway/payments-gateway.module';
import { PlatformModule } from './modules/platform/platform.module';
import { PredictiveAnalyticsModule } from './modules/predictive-analytics/predictive-analytics.module';
import { PreschoolModule } from './modules/preschool/preschool.module';
import { PushModule } from './modules/push/push.module';
import { StaffModule } from './modules/staff/staff.module';
import { StudentAIModule } from './modules/student-ai/student-ai.module';
import { StudentsModule } from './modules/students/students.module';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module';
import { TeacherAIModule } from './modules/teacher-ai/teacher-ai.module';
import { TimetableModule } from './modules/timetable/timetable.module';
import { WorkspaceModule } from './modules/workspace/workspace.module';
import { OperationsHealthController } from './operations-health.controller';
import { OperationsHealthService } from './operations-health.service';

@Module({
  imports: [
    // Configuration
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnvironment,
      envFilePath: ['.env.local', '.env'],
    }),

    // Schedule Module (for automated tasks like backups)
    ScheduleModule.forRoot(),

    // Rate Limiting (distributed via Redis with safe in-memory fallback)
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        throttlers: [
          {
            ttl: 60000, // 1 minute
            limit: 100, // 100 requests
          },
        ],
        storage: new RedisThrottlerStorage(new RedisService(configService)),
      }),
    }),

    // Bull Queue (for background jobs)
    BullModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        redis: {
          host: configService.get('REDIS_HOST', 'localhost'),
          port: configService.get('REDIS_PORT', 6379),
          password: configService.get('REDIS_PASSWORD'),
        },
      }),
      inject: [ConfigService],
    }),

    // Database
    DatabaseModule,

    // Feature Modules
    AuthModule,
    WorkspaceModule,
    OperationsModule,
    CertificatesModule,
    PreschoolModule,
    PushModule,
    InstitutionsModule,
    CampusModule,
    PlatformModule,
    StudentsModule,
    GuardiansModule,
    FeesModule,
    FinanceModule,
    PaymentsGatewayModule,
    AttendanceModule,
    ExaminationsModule,
    StaffModule,
    CommunicationsModule,
    ChatModule,
    TimetableModule,
    SubscriptionsModule,
    PredictiveAnalyticsModule,
    TeacherAIModule,
    StudentAIModule,
    AdvancedAnalyticsModule,
    ActivityFeedModule,
    MediaModule,
    BehaviorModule,
    HomeworkModule,
    BookingsModule,
    ParentPortalModule,
    GovernmentModule,
    BackupModule,
    ParentEngagementNotificationsModule,
    HrmsModule,
  ],
  controllers: [AppController, OperationsHealthController],
  providers: [
    AppService,
    OperationsHealthService,
    RedisService,
    EncryptionUtil, // Global encryption utility for sensitive credentials
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: RequestOriginGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: PortalScopeGuard },
    { provide: APP_INTERCEPTOR, useClass: OfflineWriteInterceptor },
  ],
})
export class AppModule implements NestModule {
  constructor(private tenants: TenantService) { }
  configure(consumer: MiddlewareConsumer) {
    consumer.apply((req: any, res: any, next: () => void) => this.tenants.run(next), TenantResolutionMiddleware).forRoutes('{*path}');
  }
}
