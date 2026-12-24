const VALID_HASH = /^[A-Za-z0-9_-]{4,128}$/;

export function isValidHash(hash: string): boolean {
  return VALID_HASH.test(hash);
}
