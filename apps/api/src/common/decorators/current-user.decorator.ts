import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export type AuthUser = {
  userId: string;
  email: string;
  roles: string[];
  permissions: string[];
  employeeId?: string | null;
  /** From EmployeeProfile — used to scope ADMIN to their department. */
  departmentId?: string | null;
};

export const CurrentUser = createParamDecorator((data: unknown, ctx: ExecutionContext) => {
  const request = ctx.switchToHttp().getRequest();
  return request.user as AuthUser;
});
