import { DomainRuleException } from '../../../../shared/errors/app.exception.ts';
import { ErrorCode } from '../../../../shared/errors/error-codes.ts';

const COMMON_WEAK_PASSWORDS = new Set([
  'password123',
  'password1234',
  'qwerty12345',
  'admin123456',
  'letmein1234',
  'welcome1234',
  '1234567890a',
]);

/**
 * Pure domain password policy enforcing length, character class diversity,
 * weak-password blocklist, and context checks against username/email.
 */
export class PasswordPolicy {
  public static assertStrong(
    plainPassword: string,
    context?: { email?: string; username?: string },
  ): void {
    const violations: Array<{ field: string; message: string }> = [];

    if (plainPassword.length < 10 || plainPassword.length > 128) {
      violations.push({
        field: 'password',
        message: 'Password must be between 10 and 128 characters.',
      });
    }
    if (!/[A-Z]/.test(plainPassword)) {
      violations.push({
        field: 'password',
        message: 'Password must contain at least one uppercase letter.',
      });
    }
    if (!/[a-z]/.test(plainPassword)) {
      violations.push({
        field: 'password',
        message: 'Password must contain at least one lowercase letter.',
      });
    }
    if (!/[0-9]/.test(plainPassword)) {
      violations.push({
        field: 'password',
        message: 'Password must contain at least one digit.',
      });
    }

    const lowered = plainPassword.toLowerCase();
    if (COMMON_WEAK_PASSWORDS.has(lowered)) {
      violations.push({
        field: 'password',
        message: 'Password is too common. Choose a stronger passphrase.',
      });
    }

    if (context?.username && context.username.length >= 3) {
      if (lowered.includes(context.username.toLowerCase())) {
        violations.push({
          field: 'password',
          message: 'Password must not contain your username.',
        });
      }
    }

    if (context?.email) {
      const localPart = context.email.split('@')[0]?.toLowerCase() ?? '';
      if (localPart.length >= 4 && lowered.includes(localPart)) {
        violations.push({
          field: 'password',
          message: 'Password must not contain your email address.',
        });
      }
    }

    if (violations.length > 0) {
      throw new DomainRuleException(
        ErrorCode.AUTH_PASSWORD_POLICY_VIOLATION,
        'Password does not satisfy security policy requirements.',
        violations,
      );
    }
  }
}
