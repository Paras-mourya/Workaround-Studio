import { z } from 'zod';
import { UserRole } from '../../domain/enums/user-role.enum.ts';

export const registerSchema = z.object({
  email: z.string().trim().email('Provide a valid email address.').max(254),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters.')
    .max(24, 'Username must be at most 24 characters.')
    .regex(
      /^[a-zA-Z0-9_-]+$/,
      'Username may contain only letters, numbers, underscores, and hyphens.',
    ),
  displayName: z
    .string()
    .trim()
    .min(2, 'Display name must be at least 2 characters.')
    .max(60),
  password: z
    .string()
    .min(10, 'Password must be at least 10 characters long.')
    .max(128, 'Password cannot exceed 128 characters.'),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Provide a valid email address.'),
  password: z.string().min(1, 'Password is required.').max(128),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(20, 'A valid refreshToken is required.'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.').max(128),
  newPassword: z
    .string()
    .min(10, 'New password must be at least 10 characters long.')
    .max(128, 'New password cannot exceed 128 characters.'),
});

export const updateUserRoleSchema = z.object({
  role: z.enum([UserRole.USER, UserRole.MODERATOR, UserRole.ADMIN]),
  expectedVersion: z.number().int().min(1).optional(),
});

export type RegisterDto = z.infer<typeof registerSchema>;
export type LoginDto = z.infer<typeof loginSchema>;
export type RefreshTokenDto = z.infer<typeof refreshTokenSchema>;
export type ChangePasswordDto = z.infer<typeof changePasswordSchema>;
export type UpdateUserRoleDto = z.infer<typeof updateUserRoleSchema>;
