import { ValueObject } from '../../../../shared/domain/entity.base.ts';
import { ValidationException } from '../../../../shared/errors/app.exception.ts';

interface EmailProps {
  value: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export class Email extends ValueObject<EmailProps> {
  private constructor(props: EmailProps) {
    super(props);
  }

  public static create(raw: string): Email {
    const normalized = raw.trim().toLowerCase();
    if (!normalized || normalized.length > 254 || !EMAIL_REGEX.test(normalized)) {
      throw new ValidationException('Invalid email address.', [
        { field: 'email', message: 'Provide a valid email address.' },
      ]);
    }
    return new Email({ value: normalized });
  }

  public get value(): string {
    return this.props.value;
  }
}
