import { SetMetadata, createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Role } from '@smart-table/shared';

export const IS_PUBLIC = 'isPublic';
export const ROLES_KEY = 'roles';

export interface AuthUser {
  id: string;
  restaurantId: string;
  role: Role;
}

export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Deny-by-default: any non-public route without @Roles is rejected. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user,
);
