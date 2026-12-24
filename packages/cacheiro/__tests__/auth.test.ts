import { describe, expect, it, vi } from 'vitest';

vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>();
  return { ...actual, timingSafeEqual: vi.fn(actual.timingSafeEqual) };
});

import { timingSafeEqual } from 'node:crypto';
import { parseBearerToken, safeEqual } from '../src/auth.js';

describe('parseBearerToken', () => {
  it('returns the token after the Bearer scheme', () => {
    expect(parseBearerToken('Bearer abc')).toBe('abc');
  });

  it('matches the scheme case-insensitively', () => {
    expect(parseBearerToken('bearer abc')).toBe('abc');
    expect(parseBearerToken('BEARER abc')).toBe('abc');
  });

  it('rejects a missing or empty header', () => {
    expect(parseBearerToken(undefined)).toBeUndefined();
    expect(parseBearerToken('')).toBeUndefined();
  });

  it('rejects a raw token without the scheme', () => {
    expect(parseBearerToken('abc')).toBeUndefined();
    expect(parseBearerToken('Bearerabc')).toBeUndefined();
  });

  it('rejects a scheme without a token', () => {
    expect(parseBearerToken('Bearer')).toBeUndefined();
    expect(parseBearerToken('Bearer ')).toBeUndefined();
  });

  it('rejects extra whitespace', () => {
    expect(parseBearerToken('Bearer  abc')).toBeUndefined();
    expect(parseBearerToken('Bearer a b')).toBeUndefined();
    expect(parseBearerToken('Bearer abc ')).toBeUndefined();
    expect(parseBearerToken(' Bearer abc')).toBeUndefined();
  });

  it('rejects another scheme', () => {
    expect(parseBearerToken('Basic abc')).toBeUndefined();
  });
});

describe('safeEqual', () => {
  it('matches equal strings', () => {
    expect(safeEqual('secret-token', 'secret-token')).toBe(true);
  });

  it('does not match different strings of the same length', () => {
    expect(safeEqual('secret-token', 'secret-tokeN')).toBe(false);
  });

  it('does not match strings of different lengths', () => {
    expect(safeEqual('secret-token', 'secret-token-longer')).toBe(false);
    expect(safeEqual('secret-token-longer', 'secret-token')).toBe(false);
  });

  it('does not match a prefix of the real token', () => {
    expect(safeEqual('secret', 'secret-token')).toBe(false);
    expect(safeEqual('secret-token', 'secret')).toBe(false);
  });

  it('matches two empty strings and rejects an empty string against a token', () => {
    expect(safeEqual('', '')).toBe(true);
    expect(safeEqual('', 'secret-token')).toBe(false);
    expect(safeEqual('secret-token', '')).toBe(false);
  });

  it('handles multi-byte characters', () => {
    expect(safeEqual('tökén-🔑', 'tökén-🔑')).toBe(true);
    expect(safeEqual('tökén-🔑', 'token-🔑')).toBe(false);
    expect(safeEqual('é', 'e')).toBe(false);
  });

  it('still reaches timingSafeEqual when the lengths differ', () => {
    vi.mocked(timingSafeEqual).mockClear();
    expect(safeEqual('short', 'a-much-longer-token')).toBe(false);
    expect(timingSafeEqual).toHaveBeenCalledTimes(1);
  });

  it('compares digests of equal length regardless of input length', () => {
    vi.mocked(timingSafeEqual).mockClear();
    safeEqual('a', 'a'.repeat(500));
    const [digestA, digestB] = vi.mocked(timingSafeEqual).mock.calls[0] as [Buffer, Buffer];
    expect(digestA.length).toBe(32);
    expect(digestB.length).toBe(32);
  });
});
