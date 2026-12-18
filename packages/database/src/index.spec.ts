import { describe, expect, it } from 'vitest';
import { generateUuidV7 } from './tenant-context.js';

describe('@gym/database unit helpers', () => {
  it('generates valid RFC 9562 UUIDv7 identifiers', () => {
    const id1 = generateUuidV7(1700000000000);
    const id2 = generateUuidV7(1700000000050);

    expect(id1).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(id2 > id1).toBe(true);
  });
});
