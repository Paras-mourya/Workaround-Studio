import { type PipeTransform } from '@nestjs/common';
import type { ZodType } from 'zod';
import { ValidationException } from '../errors/app.exception.ts';

export class ZodValidationPipe<TOutput> implements PipeTransform<unknown, TOutput> {
  constructor(private readonly schema: ZodType<TOutput>) {}

  public transform(value: unknown): TOutput {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
        code: issue.code,
      }));
      throw new ValidationException(
        'Input validation failed. Review the field errors and retry.',
        details,
      );
    }
    return result.data;
  }
}
