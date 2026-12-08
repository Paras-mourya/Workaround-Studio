import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ForbiddenDomainException } from '../../../../shared/errors/app.exception.ts';
import { ErrorCode } from '../../../../shared/errors/error-codes.ts';
import { ROLE_WEIGHT, type UserRole } from '../../domain/enums/user-role.enum.ts';
import { ROLES_KEY } from '../decorators/auth.decorators.ts';
import type { RequestWithAuth } from './jwt-auth.guard.ts';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  public canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const req = context.switchToHttp().getRequest<RequestWithAuth>();
    const user = req.authUser;
    if (!user) {
      throw new ForbiddenDomainException(
        ErrorCode.AUTH_INSUFFICIENT_PERMISSIONS,
        'Missing authenticated principal for role check.',
      );
    }

    const userWeight = ROLE_WEIGHT[user.role] ?? 0;
    const allowed = requiredRoles.some(
      (role) => userWeight >= (ROLE_WEIGHT[role] ?? Number.MAX_SAFE_INTEGER),
    );

    if (!allowed) {
      throw new ForbiddenDomainException(
        ErrorCode.AUTH_INSUFFICIENT_PERMISSIONS,
        `Requires one of roles [${requiredRoles.join(', ')}], current role is ${user.role}.`,
      );
    }

    return true;
  }
}
