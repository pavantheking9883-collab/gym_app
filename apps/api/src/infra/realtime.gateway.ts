import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';

@WebSocketGateway({
  namespace: '/realtime',
  transports: ['websocket'],
})
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(RealtimeGateway.name);
  private readonly allowedOrigins: Set<string>;

  constructor(private readonly configService: ConfigService) {
    const raw = this.configService.get<string>('WS_ALLOWED_ORIGINS', 'http://localhost:3000');
    this.allowedOrigins = new Set(
      raw
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    );
  }

  isOriginAllowed(origin?: string): boolean {
    if (!origin) return false;
    return this.allowedOrigins.has(origin);
  }

  handleConnection(client: Socket): void {
    const origin = client.handshake.headers.origin;
    if (!this.isOriginAllowed(origin)) {
      this.logger.warn(
        { socketId: client.id, origin },
        'Rejected WebSocket connection: invalid origin',
      );
      client.disconnect(true);
      return;
    }

    // M2 Integration Point: verify JWT handshake token & bind socket to `gym:{gymId}:user:{userId}` room.
    this.logger.log({ socketId: client.id }, 'WebSocket client connected (M1 foundation)');
  }

  handleDisconnect(client: Socket): void {
    this.logger.log({ socketId: client.id }, 'WebSocket client disconnected');
  }

  @SubscribeMessage('ping')
  handlePing(_client: Socket): { event: string; data: { ts: string } } {
    // No unrestricted broadcast: reply strictly to the requesting socket.
    return { event: 'pong', data: { ts: new Date().toISOString() } };
  }
}
