import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../../shared/password.js';

describe('password hashing (argon2id)', () => {
  it('hashes a password with argon2id and verifies it', async () => {
    const hash = await hashPassword('bubich1234');

    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(hash, 'bubich1234')).toBe(true);
    expect(await verifyPassword(hash, 'wrong-password1')).toBe(false);
  });

  it('produces different hashes for the same password (unique salt)', async () => {
    const first = await hashPassword('bubich1234');
    const second = await hashPassword('bubich1234');

    expect(first).not.toBe(second);
  });

  it('returns false for malformed hash instead of throwing', async () => {
    expect(await verifyPassword('not-a-valid-hash', 'bubich1234')).toBe(false);
  });
});
