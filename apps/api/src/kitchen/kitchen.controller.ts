import { Controller, Get, Query } from '@nestjs/common';
import { KitchenQueueQuerySchema, type KitchenQueueQuery } from '@smart-table/shared';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser, Roles, type AuthUser } from '../auth/decorators';
import { KitchenService } from './kitchen.service';

@Controller('kitchen')
export class KitchenController {
  constructor(private svc: KitchenService) {}

  // Read-only for Counter/Manager so they can watch kitchen activity; only KITCHEN can change item state.
  @Roles('KITCHEN', 'COUNTER', 'MANAGER') @Get('queue')
  queue(@CurrentUser() u: AuthUser, @Query(new ZodPipe(KitchenQueueQuerySchema)) q: KitchenQueueQuery) {
    return this.svc.queue(u.restaurantId, q.section);
  }
}
