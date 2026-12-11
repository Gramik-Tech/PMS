import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';

export const IS_DEVICE_ROUTE = 'isDeviceRoute';
export const DeviceRoute = () => SetMetadata(IS_DEVICE_ROUTE, true);

export type DeviceAuth = {
  deviceId: string;
  employeeId: string;
  userId: string;
};

export const CurrentDevice = createParamDecorator((data: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest().device as DeviceAuth;
});
