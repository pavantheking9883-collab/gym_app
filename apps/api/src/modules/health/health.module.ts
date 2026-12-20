import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { PrismaService } from '../../infra/prisma.service';
import { RedisService } from '../../infra/redis.service';

@Module({
  controllers: [HealthController],
  providers: [RedisService, PrismaService],
  exports: [RedisService, PrismaService],
})
export class HealthModule {}
