import { CanActivate, ExecutionContext, Injectable, UnauthorizedException, createParamDecorator } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DbService } from '../db/db.service';

export interface CustomerCtx {
  sessionId: string;
  restaurantId: string;
  tableId: string;
}

export const CurrentCustomer = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): CustomerCtx => ctx.switchToHttp().getRequest().customer,
);

/**
 * Customer session token guard. The token is bound to ONE table session; it stops working the moment
 * that session is closed, so a customer can never reach another table's or a later guest's data.
 */
@Injectable()
export class CustomerGuard implements CanActivate {
  constructor(private jwt: JwtService, private db: DbService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const [type, token] = String(req.headers.authorization ?? '').split(' ');
    if (type !== 'Bearer' || !token) throw new UnauthorizedException();

    let p: { sub: string; rid: string; tid: string; typ: string };
    try {
      p = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException();
    }
    if (p.typ !== 'customer') throw new UnauthorizedException();

    const rows = await this.db.query(
      `select 1 from table_sessions s join restaurants r on r.id = s.restaurant_id
        where s.id = $1 and s.restaurant_id = $2 and s.table_id = $3 and s.status = 'ACTIVE' and r.status = 'ACTIVE'`,
      [p.sub, p.rid, p.tid],
    );
    if (!rows.length) throw new UnauthorizedException('Session ended');
    req.customer = { sessionId: p.sub, restaurantId: p.rid, tableId: p.tid } satisfies CustomerCtx;
    return true;
  }
}
