import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import {
  ListOrdersQuerySchema, RejectOrderSchema, UuidParamSchema,
  type ListOrdersQuery, type RejectOrderDto,
} from '@smart-table/shared';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser, Roles, type AuthUser } from '../auth/decorators';
import { OrdersService } from './orders.service';

const idPipe = new ZodPipe(UuidParamSchema.shape.id);

@Controller('orders')
export class OrdersController {
  constructor(private svc: OrdersService) {}

  @Roles('COUNTER', 'MANAGER', 'WAITER') @Get()
  list(@CurrentUser() u: AuthUser, @Query(new ZodPipe(ListOrdersQuerySchema)) q: ListOrdersQuery) {
    return this.svc.list(u, q.status);
  }

  // Waiter acceptance additionally requires the restaurant setting and an active assignment (checked in the service).
  @Roles('COUNTER', 'MANAGER', 'WAITER') @Post(':id/accept') @HttpCode(200)
  accept(@CurrentUser() u: AuthUser, @Param('id', idPipe) id: string) {
    return this.svc.accept(u, id);
  }

  @Roles('COUNTER', 'MANAGER') @Post(':id/reject') @HttpCode(200)
  reject(@CurrentUser() u: AuthUser, @Param('id', idPipe) id: string, @Body(new ZodPipe(RejectOrderSchema)) b: RejectOrderDto) {
    return this.svc.reject(u, id, b.reason);
  }
}
