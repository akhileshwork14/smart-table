import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import * as argon2 from 'argon2';
import type { CreateUserDto, UpdateUserDto, WaiterStatus } from '@smart-table/shared';
import { DbService } from '../db/db.service';
import type { AuthUser } from '../auth/decorators';
import { AssignmentsService } from '../assignments/assignments.service';

const PUBLIC_COLS = 'u.id, u.role, u.username, u.full_name as "fullName", u.is_active as "isActive", u.created_at as "createdAt"';

@Injectable()
export class UsersService {
  constructor(private db: DbService, private assignments: AssignmentsService) {}

  async create(actor: AuthUser, dto: CreateUserDto) {
    const hash = await argon2.hash(dto.password);
    try {
      return await this.db.tx(async (c) => {
        const r = await c.query(
          `insert into users (restaurant_id, role, username, full_name, password_hash)
           values ($1, $2, $3, $4, $5) returning id, role, username, full_name as "fullName", is_active as "isActive"`,
          [actor.restaurantId, dto.role, dto.username, dto.fullName, hash],
        );
        const user = r.rows[0];
        if (dto.role === 'WAITER') {
          await c.query('insert into waiter_availability (waiter_id, restaurant_id) values ($1, $2)', [user.id, actor.restaurantId]);
        }
        await c.query(
          `insert into activity_logs (restaurant_id, actor_id, action, entity, entity_id) values ($1, $2, 'user.created', 'user', $3)`,
          [actor.restaurantId, actor.id, user.id],
        );
        return user;
      });
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException('Username already exists in this restaurant');
      throw e;
    }
  }

  /** Always scoped to the caller's restaurant. The owner (COUNTER) account is never listed. */
  list(actor: AuthUser, role?: string) {
    return this.db.query(
      `select ${PUBLIC_COLS}, wa.status as availability
         from users u left join waiter_availability wa on wa.waiter_id = u.id
        where u.restaurant_id = $1 and u.role <> 'COUNTER' and ($2::text is null or u.role::text = $2)
        order by u.role, u.full_name`,
      [actor.restaurantId, role ?? null],
    );
  }

  async update(actor: AuthUser, id: string, dto: UpdateUserDto) {
    const hash = dto.password ? await argon2.hash(dto.password) : null;
    return this.db.tx(async (c) => {
      // role <> 'COUNTER' prevents editing the owner through this endpoint.
      const r = await c.query(
        `update users set
            full_name = coalesce($3, full_name),
            is_active = coalesce($4, is_active),
            password_hash = coalesce($5, password_hash)
          where id = $1 and restaurant_id = $2 and role <> 'COUNTER'
          returning id, role, username, full_name as "fullName", is_active as "isActive"`,
        [id, actor.restaurantId, dto.fullName ?? null, dto.isActive ?? null, hash],
      );
      if (!r.rowCount) throw new NotFoundException();
      // Deactivation or password reset ends all of the user's sessions.
      if (dto.isActive === false || hash) {
        await c.query('update refresh_tokens set revoked_at = now() where user_id = $1 and revoked_at is null', [id]);
      }
      if (dto.isActive === false) {
        await c.query(`update waiter_availability set status = 'OFFLINE', updated_at = now() where waiter_id = $1`, [id]);
      }
      await c.query(
        `insert into activity_logs (restaurant_id, actor_id, action, entity, entity_id) values ($1, $2, 'user.updated', 'user', $3)`,
        [actor.restaurantId, actor.id, id],
      );
      return r.rows[0];
    });
  }

  async setAvailability(actor: AuthUser, status: WaiterStatus) {
    return this.db.tx(async (c) => {
      const r = await c.query(
        `update waiter_availability set status = $3::waiter_status, updated_at = now()
          where waiter_id = $1 and restaurant_id = $2 returning waiter_id as "waiterId", status`,
        [actor.id, actor.restaurantId, status],
      );
      if (!r.rowCount) throw new NotFoundException();
      // Coming back AVAILABLE: pick up any tables that were left UNASSIGNED.
      const picked = status === 'AVAILABLE' ? await this.assignments.assignPending(c, actor.restaurantId) : 0;
      return { ...r.rows[0], pickedUpTables: picked };
    });
  }
}
