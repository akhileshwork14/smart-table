import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { DbService } from '../db/db.service';
import { IS_PUBLIC, ROLES_KEY } from './decorators';
import type { Role } from '@smart-table/shared';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private reflector: Reflector, private jwt: JwtService, private db: DbService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;

    const req = ctx.switchToHttp().getRequest();
    const [type, token] = String(req.headers.authorization ?? '').split(' ');
    if (type !== 'Bearer' || !token) throw new UnauthorizedException();

    let payload: { sub: string; rid: string; typ: string };
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException();
    }
    if (payload.typ !== 'staff') throw new UnauthorizedException();

    // Role and active state always come from the database, never from the token,
    // so deactivation and role changes take effect immediately.
    const rows = await this.db.query<{ role: Role }>(
      `select u.role from users u join restaurants r on r.id = u.restaurant_id
       where u.id = $1 and u.restaurant_id = $2 and u.is_active and r.status = 'ACTIVE'`,
      [payload.sub, payload.rid],
    );
    if (!rows.length) throw new UnauthorizedException();
    req.user = { id: payload.sub, restaurantId: payload.rid, role: rows[0].role };
    return true;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;
    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [ctx.getHandler(), ctx.getClass()]);
    const user = ctx.switchToHttp().getRequest().user;
    if (!roles?.length || !user || !roles.includes(user.role)) throw new ForbiddenException();
    return true;
  }
}
