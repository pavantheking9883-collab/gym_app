import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { HealthStatus } from '@gym/types';
import { PrismaService } from '../../infra/prisma.service';
import { RedisService } from '../../infra/redis.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly redisService: RedisService,
    private readonly prismaService: PrismaService,
  ) {}

  @Get('live')
  @ApiOperation({ summary: 'Liveness probe (independent of external services)' })
  getLiveness(): HealthStatus {
    return {
      status: 'ok',
      service: 'gym-api',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe verifying critical dependencies' })
  async getReadiness(@Res({ passthrough: true }) res: Response): Promise<HealthStatus> {
    const [redisCheck, databaseCheck] = await Promise.all([
      this.redisService.ping(),
      this.prismaService.ping(),
    ]);
    const allUp = redisCheck.status === 'up' && databaseCheck.status === 'up';

    if (!allUp) {
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
    }

    return {
      status: allUp ? 'ok' : 'degraded',
      service: 'gym-api',
      timestamp: new Date().toISOString(),
      checks: {
        redis: redisCheck,
        database: databaseCheck,
      },
    };
  }
}
