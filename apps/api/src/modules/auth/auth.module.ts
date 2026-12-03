import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';

import { EmailService } from '../../common/services/email.service';
import { RedisService } from '../../common/services/redis.service';

import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AccountLockoutService } from './services/account-lockout.service';
import { MfaService } from './services/mfa.service';
import { PasswordResetService } from './services/password-reset.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import { LocalStrategy } from './strategies/local.strategy';


@Module({
  imports: [
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: Number(configService.get('JWT_ACCESS_TTL_SECONDS', 900)),
        },
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    AccountLockoutService,
    PasswordResetService,
    MfaService,
    EmailService,
    RedisService,
    JwtStrategy,
    LocalStrategy
  ],
  exports: [AuthService, AccountLockoutService, PasswordResetService, EmailService],
})
export class AuthModule {}

