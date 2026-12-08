import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  formatEntityEtag,
  parseVersionFromIfMatch,
} from '../../../../shared/database/optimistic-concurrency.ts';
import {
  RateLimit,
  RateLimitGuard,
} from '../../../../shared/http/rate-limit.guard.ts';
import { ZodValidationPipe } from '../../../../shared/http/zod-validation.pipe.ts';
import {
  type ChangePasswordDto,
  changePasswordSchema,
  type LoginDto,
  loginSchema,
  type RefreshTokenDto,
  refreshTokenSchema,
  type RegisterDto,
  registerSchema,
  type UpdateUserRoleDto,
  updateUserRoleSchema,
} from '../../application/dto/auth.dto.ts';
import {
  AuthService,
  type ClientRequestMeta,
} from '../../application/services/auth.service.ts';
import { UserRole } from '../../domain/enums/user-role.enum.ts';
import {
  type AuthenticatedPrincipal,
  CurrentUser,
  Roles,
} from '../decorators/auth.decorators.ts';
import { JwtAuthGuard } from '../guards/jwt-auth.guard.ts';
import { RolesGuard } from '../guards/roles.guard.ts';

function extractClientMeta(req: Request): ClientRequestMeta {
  const forwarded = req.headers['x-forwarded-for'];
  const ip =
    typeof forwarded === 'string'
      ? forwarded.split(',')[0].trim()
      : req.ip || '127.0.0.1';
  const ua = req.headers['user-agent'] || 'Unknown';
  return {
    ipAddress: ip.slice(0, 64),
    userAgent: String(ua).slice(0, 240),
  };
}

@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  @Post('register')
  @UseGuards(RateLimitGuard)
  @RateLimit({ limit: 15, windowMs: 60_000, keyPrefix: 'auth_register' })
  @HttpCode(HttpStatus.CREATED)
  public async register(
    @Body(new ZodValidationPipe(registerSchema)) dto: RegisterDto,
    @Req() req: Request,
  ) {
    return this.authService.register(dto, extractClientMeta(req));
  }

  @Post('login')
  @UseGuards(RateLimitGuard)
  @RateLimit({ limit: 20, windowMs: 60_000, keyPrefix: 'auth_login' })
  @HttpCode(HttpStatus.OK)
  public async login(
    @Body(new ZodValidationPipe(loginSchema)) dto: LoginDto,
    @Req() req: Request,
  ) {
    return this.authService.login(dto, extractClientMeta(req));
  }

  @Post('refresh')
  @UseGuards(RateLimitGuard)
  @RateLimit({ limit: 30, windowMs: 60_000, keyPrefix: 'auth_refresh' })
  @HttpCode(HttpStatus.OK)
  public async refresh(
    @Body(new ZodValidationPipe(refreshTokenSchema)) dto: RefreshTokenDto,
    @Req() req: Request,
  ) {
    return this.authService.refreshTokens(dto, extractClientMeta(req));
  }

  @Post('password/change')
  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @RateLimit({ limit: 10, windowMs: 60_000, keyPrefix: 'auth_password_change' })
  @HttpCode(HttpStatus.OK)
  public async changePassword(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(changePasswordSchema)) dto: ChangePasswordDto,
    @Req() req: Request,
  ) {
    return this.authService.changePassword(
      user.userId,
      dto,
      extractClientMeta(req),
    );
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  public async logout(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Req() req: Request,
  ) {
    return this.authService.logoutCurrentSession(
      user.userId,
      user.sessionId,
      extractClientMeta(req),
    );
  }

  @Post('logout-all')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  public async logoutAll(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Req() req: Request,
  ) {
    return this.authService.revokeAllSessions(
      user.userId,
      extractClientMeta(req),
    );
  }

  @Post('bootstrap-admin')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  public async bootstrapAdmin(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Req() req: Request,
  ) {
    return this.authService.bootstrapInitialAdmin(
      user.userId,
      extractClientMeta(req),
    );
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  public async me(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Res({ passthrough: true }) res: Response,
  ) {
    const profile = await this.authService.getProfile(user.userId);
    res.setHeader('ETag', formatEntityEtag(profile.version));
    return {
      ...profile,
      activeSessionId: user.sessionId,
    };
  }

  @Get('sessions')
  @UseGuards(JwtAuthGuard)
  public async listSessions(@CurrentUser() user: AuthenticatedPrincipal) {
    return this.authService.listSessions(user.userId, user.sessionId);
  }

  @Delete('sessions/:sessionId')
  @UseGuards(JwtAuthGuard)
  public async revokeSession(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('sessionId') sessionId: string,
    @Req() req: Request,
  ) {
    return this.authService.revokeSessionById(
      user.userId,
      sessionId,
      extractClientMeta(req),
    );
  }

  @Get('audit-logs')
  @UseGuards(JwtAuthGuard)
  public async auditLogs(@CurrentUser() user: AuthenticatedPrincipal) {
    return this.authService.getAuditLogs(user.userId, user.role);
  }

  @Patch('users/:userId/role')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  public async updateRole(
    @CurrentUser() actor: AuthenticatedPrincipal,
    @Param('userId') targetUserId: string,
    @Body(new ZodValidationPipe(updateUserRoleSchema)) dto: UpdateUserRoleDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const headerVersion = parseVersionFromIfMatch(req.headers['if-match']);
    const expectedVersion = headerVersion ?? dto.expectedVersion;
    const updated = await this.authService.updateUserRole(
      actor.userId,
      targetUserId,
      dto.role,
      extractClientMeta(req),
      expectedVersion,
    );
    res.setHeader('ETag', formatEntityEtag(updated.version));
    return updated;
  }
}
