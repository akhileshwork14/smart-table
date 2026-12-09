import { Body, Controller, Get, Patch } from '@nestjs/common';
import { UpdateSettingsSchema, type UpdateSettingsDto } from '@smart-table/shared';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser, Roles, type AuthUser } from '../auth/decorators';
import { DbService } from '../db/db.service';

const SELECT = `select waiter_can_accept_orders as "waiterCanAcceptOrders",
                       default_prep_target_minutes as "defaultPrepTargetMinutes"
                  from restaurant_settings where restaurant_id = $1`;

// Owner-only settings: Manager, Waiter and Kitchen get 403.
@Controller('settings')
export class SettingsController {
  constructor(private db: DbService) {}

  @Roles('COUNTER') @Get()
  async get(@CurrentUser() u: AuthUser) {
    return (await this.db.query(SELECT, [u.restaurantId]))[0];
  }

  @Roles('COUNTER') @Patch()
  async update(@CurrentUser() u: AuthUser, @Body(new ZodPipe(UpdateSettingsSchema)) b: UpdateSettingsDto) {
    await this.db.query(
      `update restaurant_settings set
          waiter_can_accept_orders = coalesce($2, waiter_can_accept_orders),
          default_prep_target_minutes = coalesce($3, default_prep_target_minutes),
          updated_at = now()
        where restaurant_id = $1`,
      [u.restaurantId, b.waiterCanAcceptOrders ?? null, b.defaultPrepTargetMinutes ?? null],
    );
    await this.db.query(
      `insert into activity_logs (restaurant_id, actor_id, action, entity, meta) values ($1, $2, 'settings.updated', 'settings', $3::jsonb)`,
      [u.restaurantId, u.id, JSON.stringify(b)],
    );
    return (await this.db.query(SELECT, [u.restaurantId]))[0];
  }
}
