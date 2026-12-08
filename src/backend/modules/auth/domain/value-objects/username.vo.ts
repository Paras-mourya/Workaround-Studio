import { ValueObject } from '../../../../shared/domain/entity.base.ts';
import { ValidationException } from '../../../../shared/errors/app.exception.ts';

interface UsernameProps {
  value: string;
}

const USERNAME_REGEX = /^[a-zA-Z0-9_-]{3,24}$/;
const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'root',
  'system',
  'support',
  'moderator',
  'mod',
  'api',
  'auth',
  'reddit',
]);

export class Username extends ValueObject<UsernameProps> {
  private constructor(props: UsernameProps) {
    super(props);
  }

  public static create(raw: string): Username {
    const cleaned = raw.trim().replace(/^u\//i, '');
    if (!USERNAME_REGEX.test(cleaned)) {
      throw new ValidationException('Invalid username.', [
        {
          field: 'username',
          message:
            'Username must be 3 to 24 characters using letters, numbers, underscores, or hyphens.',
        },
      ]);
    }
    if (RESERVED_USERNAMES.has(cleaned.toLowerCase())) {
      throw new ValidationException('Reserved username.', [
        {
          field: 'username',
          message: 'This username is reserved by the platform.',
        },
      ]);
    }
    return new Username({ value: cleaned.toLowerCase() });
  }

  public get value(): string {
    return this.props.value;
  }
}
