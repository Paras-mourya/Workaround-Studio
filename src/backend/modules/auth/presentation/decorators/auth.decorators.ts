import {
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { UserRole } from '../../domain/enums/user-role.enum.ts';

export interface AuthenticatedPrincipal {
  userId: string;
  email: string;
  username: string;
  role: UserRole;
  sessionId: string;
  tokenVersion: number;
}

export const ROLES_KEY = 'threadline_roles';
export const IS_PUBLIC_KEY = 'threadline_public';

export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedPrincipal | undefined => {
    const req = ctx
      .switchToHttp()
      .getRequest<{ authUser?: AuthenticatedPrincipal }>();
    return req.authUser;
  },
);
