import { z } from 'zod';

export const JoinSessionSchema = z.object({
  restaurantCode: z.string().trim().toLowerCase().min(2).max(40),
  qrToken: z.string().trim().min(16).max(64),
});
export type JoinSessionDto = z.infer<typeof JoinSessionSchema>;

// ---- menu (create schemas have defaults; update schemas deliberately do not) ----
export const CreateCategorySchema = z.object({
  name: z.string().trim().min(1).max(60),
  sortOrder: z.number().int().min(0).max(1000).default(0),
});
export type CreateCategoryDto = z.infer<typeof CreateCategorySchema>;

export const UpdateCategorySchema = z
  .object({
    name: z.string().trim().min(1).max(60).optional(),
    sortOrder: z.number().int().min(0).max(1000).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'nothing to update');
export type UpdateCategoryDto = z.infer<typeof UpdateCategorySchema>;

export const CreateMenuItemSchema = z.object({
  categoryId: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional(),
  priceMinor: z.number().int().min(0).max(10_000_000), // paise / cents
  prepTargetMinutes: z.number().int().min(1).max(240).default(15),
  sortOrder: z.number().int().min(0).max(1000).default(0),
});
export type CreateMenuItemDto = z.infer<typeof CreateMenuItemSchema>;

export const UpdateMenuItemSchema = z
  .object({
    categoryId: z.string().uuid().optional(),
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(500).optional(),
    priceMinor: z.number().int().min(0).max(10_000_000).optional(),
    prepTargetMinutes: z.number().int().min(1).max(240).optional(),
    sortOrder: z.number().int().min(0).max(1000).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'nothing to update');
export type UpdateMenuItemDto = z.infer<typeof UpdateMenuItemSchema>;

// ---- orders ----
export const PlaceOrderSchema = z.object({
  items: z
    .array(
      z.object({
        menuItemId: z.string().uuid(),
        quantity: z.number().int().min(1).max(20),
        specialInstructions: z.string().trim().max(200).optional(),
      }),
    )
    .min(1)
    .max(30),
});
export type PlaceOrderDto = z.infer<typeof PlaceOrderSchema>;

export const RejectOrderSchema = z.object({ reason: z.string().trim().min(3).max(200) });
export type RejectOrderDto = z.infer<typeof RejectOrderSchema>;

export const ManualAssignSchema = z.object({
  sessionId: z.string().uuid(),
  waiterId: z.string().uuid(),
  reason: z.string().trim().max(200).optional(),
});
export type ManualAssignDto = z.infer<typeof ManualAssignSchema>;

export const AssignmentHistoryQuerySchema = z.object({
  sessionId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type AssignmentHistoryQuery = z.infer<typeof AssignmentHistoryQuerySchema>;

export const UpdateSettingsSchema = z
  .object({
    waiterCanAcceptOrders: z.boolean().optional(),
    defaultPrepTargetMinutes: z.number().int().min(1).max(240).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'nothing to update');
export type UpdateSettingsDto = z.infer<typeof UpdateSettingsSchema>;

export const KitchenQueueQuerySchema = z.object({
  section: z.enum(['new', 'preparing', 'ready', 'served', 'delayed']).optional(),
});
export type KitchenQueueQuery = z.infer<typeof KitchenQueueQuerySchema>;

export const ListOrdersQuerySchema = z.object({
  status: z.enum(['PENDING_ACCEPTANCE', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED', 'REJECTED', 'CANCELLED']).optional(),
});
export type ListOrdersQuery = z.infer<typeof ListOrdersQuerySchema>;
