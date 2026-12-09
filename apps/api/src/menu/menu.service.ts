import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { CreateCategoryDto, CreateMenuItemDto, UpdateCategoryDto, UpdateMenuItemDto } from '@smart-table/shared';
import { DbService } from '../db/db.service';
import type { AuthUser } from '../auth/decorators';

@Injectable()
export class MenuService {
  constructor(private db: DbService) {}

  /** Categories with nested items. Customers get active only; Counter/Manager can include inactive. */
  fullMenu(restaurantId: string, includeInactive: boolean) {
    return this.db.query(
      `select c.id, c.name, c.sort_order as "sortOrder", c.is_active as "isActive",
              coalesce(json_agg(json_build_object(
                'id', i.id, 'name', i.name, 'description', i.description, 'priceMinor', i.price_minor,
                'prepTargetMinutes', i.prep_target_minutes, 'isActive', i.is_active)
                order by i.sort_order, i.name) filter (where i.id is not null and ($2::boolean or i.is_active)), '[]') as items
         from menu_categories c
         left join menu_items i on i.category_id = c.id and i.restaurant_id = c.restaurant_id
        where c.restaurant_id = $1 and ($2::boolean or c.is_active)
        group by c.id
        order by c.sort_order, c.name`,
      [restaurantId, includeInactive],
    );
  }

  async createCategory(a: AuthUser, dto: CreateCategoryDto) {
    const r = await this.db.query(
      `insert into menu_categories (restaurant_id, name, sort_order) values ($1, $2, $3)
       returning id, name, sort_order as "sortOrder", is_active as "isActive"`,
      [a.restaurantId, dto.name, dto.sortOrder],
    );
    return r[0];
  }

  async updateCategory(a: AuthUser, id: string, dto: UpdateCategoryDto) {
    const r = await this.db.query(
      `update menu_categories set name = coalesce($3, name), sort_order = coalesce($4, sort_order),
              is_active = coalesce($5, is_active)
        where id = $1 and restaurant_id = $2
        returning id, name, sort_order as "sortOrder", is_active as "isActive"`,
      [id, a.restaurantId, dto.name ?? null, dto.sortOrder ?? null, dto.isActive ?? null],
    );
    if (!r.length) throw new NotFoundException();
    return r[0];
  }

  async createItem(a: AuthUser, dto: CreateMenuItemDto) {
    try {
      const r = await this.db.query(
        `insert into menu_items (restaurant_id, category_id, name, description, price_minor, prep_target_minutes, sort_order)
         values ($1, $2, $3, $4, $5, $6, $7)
         returning id, category_id as "categoryId", name, description, price_minor as "priceMinor",
                   prep_target_minutes as "prepTargetMinutes", is_active as "isActive"`,
        [a.restaurantId, dto.categoryId, dto.name, dto.description ?? null, dto.priceMinor, dto.prepTargetMinutes, dto.sortOrder],
      );
      return r[0];
    } catch (e: any) {
      if (e?.code === '23503') throw new BadRequestException('Unknown category'); // composite FK: wrong restaurant too
      throw e;
    }
  }

  async updateItem(a: AuthUser, id: string, dto: UpdateMenuItemDto) {
    try {
      const r = await this.db.query(
        `update menu_items set category_id = coalesce($3, category_id), name = coalesce($4, name),
                description = coalesce($5, description), price_minor = coalesce($6, price_minor),
                prep_target_minutes = coalesce($7, prep_target_minutes), sort_order = coalesce($8, sort_order),
                is_active = coalesce($9, is_active)
          where id = $1 and restaurant_id = $2
          returning id, category_id as "categoryId", name, description, price_minor as "priceMinor",
                    prep_target_minutes as "prepTargetMinutes", is_active as "isActive"`,
        [id, a.restaurantId, dto.categoryId ?? null, dto.name ?? null, dto.description ?? null, dto.priceMinor ?? null,
         dto.prepTargetMinutes ?? null, dto.sortOrder ?? null, dto.isActive ?? null],
      );
      if (!r.length) throw new NotFoundException();
      return r[0];
    } catch (e: any) {
      if (e?.code === '23503') throw new BadRequestException('Unknown category');
      throw e;
    }
  }
}
