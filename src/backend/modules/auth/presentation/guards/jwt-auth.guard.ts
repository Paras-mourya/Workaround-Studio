import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { UnauthorizedDomainException } from '../../../../shared/errors/app.exception.ts';
import { ErrorCode } from '../../../../shared/errors/error-codes.ts';
import { isSessionActive } from '../../domain/entities/auth-session.entity.ts';
import {
  type ITokenProvider,
  TOKEN_PROVIDER,
} from '../../domain/ports/crypto.ports.ts';
import {
  AUTH_REPOSITORY,
  type IAuthRepository,
} from '../../domain/repositories/auth.repository.port.ts';
import type { AuthenticatedPrincipal } from '../decorators/auth.decorators.ts';

export interface RequestWithAuth extends Request {
  authUser?: AuthenticatedPrincipal;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    @Inject(TOKEN_PROVIDER) private readonly tokenProvider: ITokenProvider,
    @Inject(AUTH_REPOSITORY) private readonly authRepo: IAuthRepository,
  ) {}

  public async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<RequestWithAuth>();
    const principal = await this.resolvePrincipal(req);
    if (!principal) {
      throw new UnauthorizedDomainException(
        ErrorCode.AUTH_TOKEN_MISSING,
        'Authorization Bearer token is required.',
      );
    }
    req.authUser = principal;
    return true;
  }

  public async resolvePrincipal(
    req: RequestWithAuth,
  ): Promise<AuthenticatedPrincipal | null> {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return null;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      return null;
    }

    const claims = this.tokenProvider.verifyAccessToken(token);

    const [session, user] = await Promise.all([
      this.authRepo.findSessionById(claims.sid),
      this.authRepo.findUserById(claims.sub),
    ]);

    if (!session || !isSessionActive(session) || session.userId !== claims.sub) {
      throw new UnauthorizedDomainException(
        ErrorCode.AUTH_TOKEN_INVALID,
        'Session has been revoked or expired.',
      );
    }

    if (!user || user.isSuspended()) {
      throw new UnauthorizedDomainException(
        ErrorCode.AUTH_TOKEN_INVALID,
        'User account is no longer active.',
      );
    }

    if (user.tokenVersion !== claims.tv) {
      throw new UnauthorizedDomainException(
        ErrorCode.AUTH_TOKEN_VERSION_MISMATCH,
        'Access token was invalidated by a recent security event. Please sign in again.',
      );
    }

    return {
      userId: user.id,
      email: user.email,
      username: user.username,
      role: user.role,
      sessionId: session.id,
      tokenVersion: user.tokenVersion,
    };
  }
}

@Injectable()
export class OptionalAuthGuard implements CanActivate {
  constructor(@Inject(JwtAuthGuard) private readonly jwtAuthGuard: JwtAuthGuard) {}

  public async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<RequestWithAuth>();
    try {
      const principal = await this.jwtAuthGuard.resolvePrincipal(req);
      if (principal) {
        req.authUser = principal;
      }
    } catch {
      // Optional guard allows anonymous feed reads when token is absent or expired
    }
    return true;
  }
}
