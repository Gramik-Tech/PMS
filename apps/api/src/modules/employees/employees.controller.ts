import { Body, Controller, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { PermissionKey } from '@pms/shared';
import { EmployeesService } from './employees.service';
import { CreateEmployeeDto, UpdateEmployeeDto } from './dto/employee.dto';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';

@Controller('employees')
@UseGuards(PermissionsGuard)
export class EmployeesController {
  constructor(private employees: EmployeesService) {}

  @Get()
  @RequirePermissions(PermissionKey.EMPLOYEES_READ)
  list(@Query('search') search?: string) {
    return this.employees.list(search);
  }

  @Post()
  @RequirePermissions(PermissionKey.EMPLOYEES_WRITE)
  create(@Body() dto: CreateEmployeeDto) {
    return this.employees.create(dto);
  }

  @Get(':id')
  @RequirePermissions(PermissionKey.EMPLOYEES_READ)
  get(@Param('id') id: string) {
    return this.employees.get(id);
  }

  @Put(':id')
  @RequirePermissions(PermissionKey.EMPLOYEES_WRITE)
  update(@Param('id') id: string, @Body() dto: UpdateEmployeeDto) {
    return this.employees.update(id, dto);
  }
}
