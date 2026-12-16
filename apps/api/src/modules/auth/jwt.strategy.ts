import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';

type JwtPayload = { sub: string; email: string };

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
    });
  }

  async validate(payload: JwtPayload): Promise<AuthUser> {
    const user = await this.prisma.user.findFirst({
      where: { id: payload.sub, deletedAt: null, isActive: true },
      include: {
        roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
        employeeProfile: true,
      },
    });
    if (!user) throw new UnauthorizedException('User not found or inactive');

    const roles = user.roles.map((r) => r.role.key);
    const permissions = [
      ...new Set(
        user.roles.flatMap((r) => r.role.permissions.map((rp) => rp.permission.key)),
      ),
    ];

    return {
      userId: user.id,
      email: user.email,
      roles,
      permissions,
      employeeId: user.employeeProfile?.id ?? null,
      departmentId: user.employeeProfile?.departmentId ?? null,
    };
  }
}
