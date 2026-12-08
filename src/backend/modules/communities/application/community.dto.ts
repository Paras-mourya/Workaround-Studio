import { z } from 'zod';

export const createCommunitySchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'Community slug must be at least 3 characters.')
    .max(32, 'Community slug must be at most 32 characters.')
    .regex(
      /^[a-z0-9_]+$/,
      'Slug may contain only lowercase letters, numbers, and underscores.',
    ),
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(80),
  description: z
    .string()
    .trim()
    .min(10, 'Description must be at least 10 characters.')
    .max(500),
});

export const updateCommunitySchema = z
  .object({
    title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(80).optional(),
    description: z
      .string()
      .trim()
      .min(10, 'Description must be at least 10 characters.')
      .max(500)
      .optional(),
    expectedVersion: z.number().int().min(1).optional(),
  })
  .refine(
    (val) => val.title !== undefined || val.description !== undefined,
    'Provide at least one field (title or description) to update.',
  );

export type CreateCommunityDto = z.infer<typeof createCommunitySchema>;
export type UpdateCommunityDto = z.infer<typeof updateCommunitySchema>;
