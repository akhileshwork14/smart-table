import { Body, Controller, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import {
  CreateTableSchema, UpdateTableSchema, UuidParamSchema,
  type CreateTableDto, type UpdateTableDto,
} from '@smart-table/shared';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser, Roles, type AuthUser } from '../auth/decorators';
import { TablesService } from './tables.service';

@Controller('tables')
export class TablesController {
  constructor(private svc: TablesService) {}

  @Roles('COUNTER') @Post() @HttpCode(201)
  create(@CurrentUser() u: AuthUser, @Body(new ZodPipe(CreateTableSchema)) b: CreateTableDto) {
    return this.svc.create(u, b);
  }

  @Roles('COUNTER') @Patch(':id')
  update(
    @CurrentUser() u: AuthUser,
    @Param('id', new ZodPipe(UuidParamSchema.shape.id)) id: string,
    @Body(new ZodPipe(UpdateTableSchema)) b: UpdateTableDto,
  ) {
    return this.svc.update(u, id, b);
  }

  @Roles('COUNTER') @Get(':id/qr')
  qr(@CurrentUser() u: AuthUser, @Param('id', new ZodPipe(UuidParamSchema.shape.id)) id: string) {
    return this.svc.qr(u, id);
  }

  @Roles('COUNTER', 'MANAGER', 'WAITER') @Get()
  list(@CurrentUser() u: AuthUser) {
    return this.svc.list(u);
  }
}
