import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class DeviceAuthGuard implements CanActivate {
  constructor(
    private jwt: JwtService,
    private config: ConfigService,
    private prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const header = request.headers.authorization as string | undefined;
    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Device token required');
    }
    const token = header.slice(7);
    let payload: { sub: string; typ?: string };
    try {
      payload = await this.jwt.verifyAsync(token, {
        secret: this.config.getOrThrow('DEVICE_JWT_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid device token');
    }
    if (payload.typ !== 'device') throw new UnauthorizedException('Invalid device token type');

    const device = await this.prisma.monitoringDevice.findFirst({
      where: { id: payload.sub, isRevoked: false },
    });
    if (!device || !device.employeeId || !device.userId) {
      throw new UnauthorizedException('Device revoked or incomplete');
    }

    const tokenHash = createHash('sha256').update(token).digest('hex');
    if (device.deviceTokenHash && device.deviceTokenHash !== tokenHash) {
      throw new UnauthorizedException('Device token revoked');
    }

    request.device = {
      deviceId: device.id,
      employeeId: device.employeeId,
      userId: device.userId,
    };
    return true;
  }
}
