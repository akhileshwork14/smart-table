import { z } from 'zod';

const username = z
  .string()
  .trim()
  .min(3)
  .max(40)
  .regex(/^[a-zA-Z0-9._-]+$/, 'letters, digits, dot, underscore, dash only');
const password = z.string().min(10).max(128);

export const LoginSchema = z.object({
  restaurantCode: z.string().trim().min(2).max(40),
  username,
  password: z.string().min(1).max(128),
});
export type LoginDto = z.infer<typeof LoginSchema>;

export const RefreshSchema = z.object({ refreshToken: z.string().min(20).max(200) });
export type RefreshDto = z.infer<typeof RefreshSchema>;

export const OnboardRestaurantSchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(40)
    .regex(/^[a-z0-9-]+$/),
  name: z.string().trim().min(2).max(120),
  counter: z.object({
    username,
    fullName: z.string().trim().min(2).max(120),
    password,
    email: z.string().trim().toLowerCase().email().max(200), // receives the Counter login OTP
  }),
});
export type OnboardRestaurantDto = z.infer<typeof OnboardRestaurantSchema>;

export const CreateUserSchema = z.object({
  role: z.enum(['MANAGER', 'WAITER', 'KITCHEN']),
  username,
  fullName: z.string().trim().min(2).max(120),
  password,
});
export type CreateUserDto = z.infer<typeof CreateUserSchema>;

export const UpdateUserSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120).optional(),
    isActive: z.boolean().optional(),
    password: password.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'nothing to update');
export type UpdateUserDto = z.infer<typeof UpdateUserSchema>;

export const ListUsersQuerySchema = z.object({
  role: z.enum(['MANAGER', 'WAITER', 'KITCHEN']).optional(),
});

export const AvailabilitySchema = z.object({
  status: z.enum(['AVAILABLE', 'BUSY', 'ON_BREAK', 'OFFLINE']),
});

export const CreateTableSchema = z.object({
  code: z.string().trim().min(1).max(20),
  label: z.string().trim().min(1).max(60),
  capacity: z.number().int().min(1).max(50).default(4),
});
export type CreateTableDto = z.infer<typeof CreateTableSchema>;

export const UpdateTableSchema = z
  .object({
    label: z.string().trim().min(1).max(60).optional(),
    capacity: z.number().int().min(1).max(50).optional(),
    isActive: z.boolean().optional(),
    state: z.enum(['AVAILABLE', 'RESERVED']).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'nothing to update');
export type UpdateTableDto = z.infer<typeof UpdateTableSchema>;

export const UuidParamSchema = z.object({ id: z.string().uuid() });

// ---- Counter two-factor login ----
export const OtpSendSchema = z.object({
  challengeId: z.string().uuid(),
  captchaId: z.string().uuid(),
  captchaAnswer: z.string().trim().min(3).max(10),
});
export type OtpSendDto = z.infer<typeof OtpSendSchema>;

export const OtpVerifySchema = z.object({
  challengeId: z.string().uuid(),
  otp: z.string().trim().regex(/^\d{6}$/, 'The code is 6 digits'),
});
export type OtpVerifyDto = z.infer<typeof OtpVerifySchema>;

export const CounterEmailSchema = z.object({ email: z.string().trim().toLowerCase().email().max(200) });
export type CounterEmailDto = z.infer<typeof CounterEmailSchema>;
