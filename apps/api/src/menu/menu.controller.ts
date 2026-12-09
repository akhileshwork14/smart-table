import { Body, Controller, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import {
  CreateCategorySchema, CreateMenuItemSchema, UpdateCategorySchema, UpdateMenuItemSchema, UuidParamSchema,
  type CreateCategoryDto, type CreateMenuItemDto, type UpdateCategoryDto, type UpdateMenuItemDto,
} from '@smart-table/shared';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser, Roles, type AuthUser } from '../auth/decorators';
import { MenuService } from './menu.service';

const idPipe = new ZodPipe(UuidParamSchema.shape.id);

@Controller('menu')
export class MenuController {
  constructor(private svc: MenuService) {}

  // Manager is read-only; only the Counter edits menu and prices.
  @Roles('COUNTER', 'MANAGER') @Get()
  full(@CurrentUser() u: AuthUser) {
    return this.svc.fullMenu(u.restaurantId, true);
  }

  @Roles('COUNTER') @Post('categories') @HttpCode(201)
  createCategory(@CurrentUser() u: AuthUser, @Body(new ZodPipe(CreateCategorySchema)) b: CreateCategoryDto) {
    return this.svc.createCategory(u, b);
  }

  @Roles('COUNTER') @Patch('categories/:id')
  updateCategory(@CurrentUser() u: AuthUser, @Param('id', idPipe) id: string, @Body(new ZodPipe(UpdateCategorySchema)) b: UpdateCategoryDto) {
    return this.svc.updateCategory(u, id, b);
  }

  @Roles('COUNTER') @Post('items') @HttpCode(201)
  createItem(@CurrentUser() u: AuthUser, @Body(new ZodPipe(CreateMenuItemSchema)) b: CreateMenuItemDto) {
    return this.svc.createItem(u, b);
  }

  @Roles('COUNTER') @Patch('items/:id')
  updateItem(@CurrentUser() u: AuthUser, @Param('id', idPipe) id: string, @Body(new ZodPipe(UpdateMenuItemSchema)) b: UpdateMenuItemDto) {
    return this.svc.updateItem(u, id, b);
  }
}
