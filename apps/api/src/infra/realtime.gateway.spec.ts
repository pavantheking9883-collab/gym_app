import type { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { RealtimeGateway } from './realtime.gateway';

describe('RealtimeGateway origin validation', () => {
  const mockConfig = {
    get: () => 'http://localhost:3000,https://member.gym.in',
  } as unknown as ConfigService;
  const gateway = new RealtimeGateway(mockConfig);

  it('allows explicitly allowlisted origins', () => {
    expect(gateway.isOriginAllowed('http://localhost:3000')).toBe(true);
    expect(gateway.isOriginAllowed('https://member.gym.in')).toBe(true);
  });

  it('rejects missing or unauthorized origins', () => {
    expect(gateway.isOriginAllowed(undefined)).toBe(false);
    expect(gateway.isOriginAllowed('https://evil.example.com')).toBe(false);
  });
});
