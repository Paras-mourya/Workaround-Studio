import { Global, Module } from '@nestjs/common';
import { RateLimitGuard } from '../../shared/http/rate-limit.guard.ts';
import { AuthService } from './application/services/auth.service.ts';
import {
  PASSWORD_HASHER,
  TOKEN_PROVIDER,
} from './domain/ports/crypto.ports.ts';
import { AUTH_REPOSITORY } from './domain/repositories/auth.repository.port.ts';
import { PasswordHasherService } from './infrastructure/crypto/password-hasher.service.ts';
import { TokenService } from './infrastructure/crypto/token.service.ts';
import { DrizzleAuthRepository } from './infrastructure/repositories/drizzle-auth.repository.ts';
import { AuthController } from './presentation/controllers/auth.controller.ts';
import {
  JwtAuthGuard,
  OptionalAuthGuard,
} from './presentation/guards/jwt-auth.guard.ts';
import { RolesGuard } from './presentation/guards/roles.guard.ts';

@Global()
@Module({
  controllers: [AuthController],
  providers: [
    {
      provide: AUTH_REPOSITORY,
      useClass: DrizzleAuthRepository,
    },
    {
      provide: PASSWORD_HASHER,
      useClass: PasswordHasherService,
    },
    {
      provide: TOKEN_PROVIDER,
      useClass: TokenService,
    },
    AuthService,
    RateLimitGuard,
    JwtAuthGuard,
    OptionalAuthGuard,
    RolesGuard,
  ],
  exports: [
    AUTH_REPOSITORY,
    PASSWORD_HASHER,
    TOKEN_PROVIDER,
    AuthService,
    RateLimitGuard,
    JwtAuthGuard,
    OptionalAuthGuard,
    RolesGuard,
  ],
})
export class AuthModule {}
