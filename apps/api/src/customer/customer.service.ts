import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { JoinSessionDto, PlaceOrderDto } from '@smart-table/shared';
import { DbService } from '../db/db.service';
import { MenuService } from '../menu/menu.service';
import { AssignmentsService } from '../assignments/assignments.service';
import { ORDER_SELECT } from '../orders/order.queries';
import type { CustomerCtx } from './customer.guard';

const MAX_PENDING_ORDERS = 5;

@Injectable()
export class CustomerService {
  constructor(
    private db: DbService,
    private jwt: JwtService,
    private menu: MenuService,
    private assignments: AssignmentsService,
  ) {}

  /** QR scan: finds (or opens) the table's single active session and returns a session-bound token. */
  async join(dto: JoinSessionDto) {
    const found = await this.db.query<{ table_id: string; restaurant_id: string; label: string; restaurant_name: string }>(
      `select t.id as table_id, t.restaurant_id, t.label, r.name as restaurant_name
         from dining_tables t join restaurants r on r.id = t.restaurant_id
        where lower(r.code) = $1 and t.qr_token = $2 and t.is_active and r.status = 'ACTIVE'`,
      [dto.restaurantCode, dto.qrToken],
    );
    const t = found[0];
    if (!t) throw new NotFoundException('Invalid QR code'); // same answer for wrong code or wrong token

    const sessionId = await this.db.tx(async (c) => {
      const existing = await c.query(`select id from table_sessions where table_id = $1 and status = 'ACTIVE'`, [t.table_id]);
      if (existing.rowCount) return existing.rows[0].id as string;
      const ins = await c.query(
        `insert into table_sessions (restaurant_id, table_id) values ($1, $2)
         on conflict (table_id) where status = 'ACTIVE' do nothing returning id`,
        [t.restaurant_id, t.table_id],
      );
      if (ins.rowCount) {
        await c.query(`update dining_tables set state = 'OCCUPIED' where id = $1`, [t.table_id]);
        // Same transaction: session creation and waiter assignment succeed or fail together.
        await this.assignments.autoAssign(c, t.restaurant_id, t.table_id, ins.rows[0].id);
        return ins.rows[0].id as string;
      }
      // Lost a race with a simultaneous scan: use the winner's session.
      const again = await c.query(`select id from table_sessions where table_id = $1 and status = 'ACTIVE'`, [t.table_id]);
      return again.rows[0].id as string;
    });

    const token = await this.jwt.signAsync(
      { sub: sessionId, rid: t.restaurant_id, tid: t.table_id, typ: 'customer' },
      { expiresIn: '12h' },
    );
    return { token, sessionId, tableLabel: t.label, restaurantName: t.restaurant_name };
  }

  menuFor(ctx: CustomerCtx) {
    return this.menu.fullMenu(ctx.restaurantId, false);
  }

  async placeOrder(ctx: CustomerCtx, dto: PlaceOrderDto) {
    return this.db.tx(async (c) => {
      // Shared lock: blocks a concurrent session close from slipping in between check and insert.
      const live = await c.query(
        `select 1 from table_sessions where id = $1 and restaurant_id = $2 and status = 'ACTIVE' for share`,
        [ctx.sessionId, ctx.restaurantId],
      );
      if (!live.rowCount) throw new ConflictException('Session ended');

      const pending = await c.query(
        `select count(*)::int as n from orders where table_session_id = $1 and status = 'PENDING_ACCEPTANCE'`,
        [ctx.sessionId],
      );
      if (pending.rows[0].n >= MAX_PENDING_ORDERS) {
        throw new HttpException('Too many orders awaiting acceptance', HttpStatus.TOO_MANY_REQUESTS);
      }

      const ids = [...new Set(dto.items.map((i) => i.menuItemId))];
      // Prices and names come from the database, never from the client.
      const menuRows = await c.query(
        `select i.id, i.name, i.price_minor, i.prep_target_minutes
           from menu_items i join menu_categories mc on mc.id = i.category_id and mc.restaurant_id = i.restaurant_id
          where i.restaurant_id = $1 and i.id = any($2::uuid[]) and i.is_active and mc.is_active`,
        [ctx.restaurantId, ids],
      );
      if (menuRows.rowCount !== ids.length) throw new BadRequestException('One or more items are unavailable');
      const byId = new Map(menuRows.rows.map((r) => [r.id as string, r]));

      const order = await c.query(
        `insert into orders (restaurant_id, table_id, table_session_id) values ($1, $2, $3) returning id`,
        [ctx.restaurantId, ctx.tableId, ctx.sessionId],
      );
      const orderId = order.rows[0].id as string;

      for (const line of dto.items) {
        const m = byId.get(line.menuItemId)!;
        const item = await c.query(
          `insert into order_items (restaurant_id, order_id, menu_item_id, name_snapshot, price_minor_snapshot,
                                    quantity, special_instructions, prep_target_minutes)
           values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
          [ctx.restaurantId, orderId, m.id, m.name, m.price_minor, line.quantity, line.specialInstructions ?? null, m.prep_target_minutes],
        );
        await c.query(
          `insert into food_preparation_status (restaurant_id, order_id, order_item_id, from_status, to_status, actor_role)
           values ($1, $2, $3, null, 'PENDING_ACCEPTANCE', 'CUSTOMER')`,
          [ctx.restaurantId, orderId, item.rows[0].id],
        );
      }

      const full = await c.query(`${ORDER_SELECT} where o.id = $1 and o.restaurant_id = $2 group by o.id, t.id`, [orderId, ctx.restaurantId]);
      return full.rows[0];
    });
  }

  /** Only this session's orders. The session id comes from the verified token. */
  orders(ctx: CustomerCtx) {
    return this.db.query(
      `${ORDER_SELECT} where o.table_session_id = $1 and o.restaurant_id = $2 group by o.id, t.id order by o.created_at desc`,
      [ctx.sessionId, ctx.restaurantId],
    );
  }
}
