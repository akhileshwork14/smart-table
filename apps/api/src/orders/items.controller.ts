import { Controller, HttpCode, Param, Post } from '@nestjs/common';
import { UuidParamSchema } from '@smart-table/shared';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser, Roles, type AuthUser } from '../auth/decorators';
import { ItemsService } from './items.service';

const idPipe = new ZodPipe(UuidParamSchema.shape.id);

@Controller('order-items')
export class ItemsController {
  constructor(private svc: ItemsService) {}

  // Kitchen only: waiters, managers and the counter cannot start or ready food.
  @Roles('KITCHEN') @Post(':id/start') @HttpCode(200)
  start(@CurrentUser() u: AuthUser, @Param('id', idPipe) id: string) {
    return this.svc.step(u, id, 'start');
  }

  @Roles('KITCHEN') @Post(':id/ready') @HttpCode(200)
  ready(@CurrentUser() u: AuthUser, @Param('id', idPipe) id: string) {
    return this.svc.step(u, id, 'ready');
  }

  // The assigned waiter serves. Counter/Manager may override (e.g. a waiter forgot). Kitchen can never serve.
  @Roles('WAITER', 'COUNTER', 'MANAGER') @Post(':id/serve') @HttpCode(200)
  serve(@CurrentUser() u: AuthUser, @Param('id', idPipe) id: string) {
    return this.svc.step(u, id, 'serve');
  }
}
