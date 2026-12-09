import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  JoinSessionSchema, PlaceOrderSchema, type JoinSessionDto, type PlaceOrderDto,
} from '@smart-table/shared';
import { ZodPipe } from '../common/zod.pipe';
import { Public } from '../auth/decorators';
import { CurrentCustomer, CustomerGuard, type CustomerCtx } from './customer.guard';
import { CustomerService } from './customer.service';

// @Public() only skips the STAFF guards; CustomerGuard then protects every route except the QR join.
@Controller('public')
export class CustomerController {
  constructor(private svc: CustomerService) {}

  @Public() @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post('sessions') @HttpCode(200)
  join(@Body(new ZodPipe(JoinSessionSchema)) b: JoinSessionDto) {
    return this.svc.join(b);
  }

  @Public() @UseGuards(CustomerGuard) @Get('menu')
  menu(@CurrentCustomer() c: CustomerCtx) {
    return this.svc.menuFor(c);
  }

  @Public() @UseGuards(CustomerGuard) @Throttle({ default: { limit: 15, ttl: 60_000 } }) @Post('orders') @HttpCode(201)
  place(@CurrentCustomer() c: CustomerCtx, @Body(new ZodPipe(PlaceOrderSchema)) b: PlaceOrderDto) {
    return this.svc.placeOrder(c, b);
  }

  @Public() @UseGuards(CustomerGuard) @Get('orders')
  orders(@CurrentCustomer() c: CustomerCtx) {
    return this.svc.orders(c);
  }
}
