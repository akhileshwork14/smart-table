import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import * as argon2 from 'argon2';
import type { OnboardRestaurantDto } from '@smart-table/shared';
import { DbService } from '../db/db.service';

@Injectable()
export class RestaurantsService {
  constructor(private db: DbService) {}

  /** Creates a restaurant, its settings row, assignment state and its single Counter (owner) account. */
  async onboard(dto: OnboardRestaurantDto) {
    const hash = await argon2.hash(dto.counter.password);
    try {
      return await this.db.tx(async (c) => {
        const r = await c.query(
          'insert into restaurants (code, name) values ($1, $2) returning id, code, name',
          [dto.code, dto.name],
        );
        const restaurant = r.rows[0];
        await c.query('insert into restaurant_settings (restaurant_id) values ($1)', [restaurant.id]);
        await c.query('insert into restaurant_assignment_state (restaurant_id) values ($1)', [restaurant.id]);
        const u = await c.query(
          `insert into users (restaurant_id, role, username, full_name, password_hash, email)
           values ($1, 'COUNTER', $2, $3, $4, $5) returning id, username`,
          [restaurant.id, dto.counter.username, dto.counter.fullName, hash, dto.counter.email],
        );
        await c.query(
          `insert into activity_logs (restaurant_id, action, entity, entity_id) values ($1, 'restaurant.onboarded', 'restaurant', $2)`,
          [restaurant.id, restaurant.id],
        );
        return { restaurant, counter: u.rows[0] };
      });
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException('Restaurant code already exists');
      throw e;
    }
  }

  /** Sets or changes the owner's OTP email (platform operator only). Also ends the owner's active sessions. */
  async setCounterEmail(code: string, email: string) {
    return this.db.tx(async (c) => {
      const r = await c.query(
        `update users u set email = $2 from restaurants r
          where r.id = u.restaurant_id and lower(r.code) = lower($1) and u.role = 'COUNTER' returning u.id`,
        [code, email],
      );
      if (!r.rowCount) throw new NotFoundException('Restaurant not found');
      await c.query('update refresh_tokens set revoked_at = now() where user_id = $1 and revoked_at is null', [r.rows[0].id]);
      await c.query(`delete from login_challenges where user_id = $1 and consumed_at is null`, [r.rows[0].id]);
      return { ok: true };
    });
  }
}
