import { z } from 'zod';

const safeHttpUrlSchema = z
  .string()
  .trim()
  .url('Link URL must be a valid URL.')
  .refine((val) => {
    try {
      const parsed = new URL(val);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Link URL must use http:// or https:// protocol.')
  .optional()
  .or(z.literal(''));

export const createPostSchema = z.object({
  communitySlug: z.string().trim().min(2, 'Community slug is required.').max(32),
  title: z.string().trim().min(5, 'Title must be at least 5 characters.').max(220),
  body: z.string().trim().min(10, 'Body must be at least 10 characters.').max(10000),
  linkUrl: safeHttpUrlSchema,
});

export const updatePostSchema = z
  .object({
    title: z.string().trim().min(5, 'Title must be at least 5 characters.').max(220).optional(),
    body: z.string().trim().min(10, 'Body must be at least 10 characters.').max(10000).optional(),
    linkUrl: safeHttpUrlSchema.nullable(),
    isLocked: z.boolean().optional(),
    expectedVersion: z.number().int().min(1).optional(),
  })
  .refine(
    (val) =>
      val.title !== undefined ||
      val.body !== undefined ||
      val.linkUrl !== undefined ||
      val.isLocked !== undefined,
    'Provide at least one field (title, body, linkUrl, or isLocked) to update.',
  );

export const feedQuerySchema = z.object({
  community: z.string().trim().max(32).optional(),
  sort: z.enum(['hot', 'new', 'top']).default('hot'),
  limit: z.coerce.number().int().min(1).max(50).default(25),
});

export type CreatePostDto = z.infer<typeof createPostSchema>;
export type UpdatePostDto = z.infer<typeof updatePostSchema>;
export type FeedQueryDto = z.infer<typeof feedQuerySchema>;
