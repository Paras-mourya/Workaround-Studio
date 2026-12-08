import { Injectable } from '@nestjs/common';
import crypto from 'node:crypto';
import type { IPasswordHasher } from '../../domain/ports/crypto.ports.ts';

const KEY_LENGTH = 64;
const SALT_BYTES = 16;
const SCRYPT_OPTIONS: crypto.ScryptOptions = {
  N: 16384,
  r: 8,
  p: 1,
};

function scryptDerive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, KEY_LENGTH, SCRYPT_OPTIONS, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(derivedKey);
    });
  });
}

// Precomputed dummy digest to equalize CPU timing when login targets an unknown email
const DUMMY_SALT = '00112233445566778899aabbccddeeff';
const DUMMY_HASH_PROMISE = scryptDerive('timing-defense-dummy-password', DUMMY_SALT);

@Injectable()
export class PasswordHasherService implements IPasswordHasher {
  public async hash(plainPassword: string): Promise<string> {
    const salt = crypto.randomBytes(SALT_BYTES).toString('hex');
    const derivedKey = await scryptDerive(plainPassword, salt);
    return `scrypt$16384$8$1$${salt}$${derivedKey.toString('hex')}`;
  }

  public async verify(plainPassword: string, encodedHash: string): Promise<boolean> {
    const parts = encodedHash.split('$');
    if (parts[0] !== 'scrypt') {
      return false;
    }

    // Support both versioned format (scrypt$N$r$p$salt$hash) and legacy 3-part format
    const salt = parts.length === 6 ? parts[4] : parts.length === 3 ? parts[1] : null;
    const storedHex = parts.length === 6 ? parts[5] : parts.length === 3 ? parts[2] : null;
    if (!salt || !storedHex) {
      return false;
    }

    const storedBuf = Buffer.from(storedHex, 'hex');
    const derivedBuf = await scryptDerive(plainPassword, salt);

    if (storedBuf.length !== derivedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(storedBuf, derivedBuf);
  }

  public async consumeConstantTime(plainPassword: string): Promise<void> {
    const dummy = await DUMMY_HASH_PROMISE;
    const candidate = await scryptDerive(plainPassword, DUMMY_SALT);
    crypto.timingSafeEqual(dummy, candidate);
  }
}
