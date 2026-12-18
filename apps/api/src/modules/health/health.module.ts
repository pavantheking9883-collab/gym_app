import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { RedisService } from '../../infra/redis.service';

@Module({
  controllers: [HealthController],
  providers: [RedisService],
  exports: [RedisService],
})
export class HealthModule {}
