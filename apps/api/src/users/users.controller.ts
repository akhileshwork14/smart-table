import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import {
  AvailabilitySchema, CreateUserSchema, ListUsersQuerySchema, UpdateUserSchema, UuidParamSchema,
  type CreateUserDto, type UpdateUserDto, type WaiterStatus,
} from '@smart-table/shared';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser, Roles, type AuthUser } from '../auth/decorators';
import { UsersService } from './users.service';

const idPipe = new ZodPipe(UuidParamSchema.shape.id);

@Controller()
export class UsersController {
  constructor(private svc: UsersService) {}

  // Only the Counter (owner) manages staff accounts.
  @Roles('COUNTER') @Post('users') @HttpCode(201)
  create(@CurrentUser() u: AuthUser, @Body(new ZodPipe(CreateUserSchema)) b: CreateUserDto) {
    return this.svc.create(u, b);
  }

  @Roles('COUNTER', 'MANAGER') @Get('users')
  list(@CurrentUser() u: AuthUser, @Query(new ZodPipe(ListUsersQuerySchema)) q: z.infer<typeof ListUsersQuerySchema>) {
    return this.svc.list(u, q.role);
  }

  @Roles('COUNTER') @Patch('users/:id')
  update(@CurrentUser() u: AuthUser, @Param('id', idPipe) id: string, @Body(new ZodPipe(UpdateUserSchema)) b: UpdateUserDto) {
    return this.svc.update(u, id, b);
  }

  // A waiter changes only their own availability.
  @Roles('WAITER') @Patch('me/availability')
  availability(@CurrentUser() u: AuthUser, @Body(new ZodPipe(AvailabilitySchema)) b: { status: WaiterStatus }) {
    return this.svc.setAvailability(u, b.status);
  }
}
