import { Body, Controller, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { PermissionKey } from '@pms/shared';
import { ProjectsService } from './projects.service';
import { CreateProjectDto, UpdateProjectDto } from './dto/project.dto';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

@Controller('projects')
@UseGuards(PermissionsGuard)
export class ProjectsController {
  constructor(private projects: ProjectsService) {}

  @Get()
  @RequirePermissions(PermissionKey.PROJECTS_READ)
  list(@CurrentUser() user: AuthUser) {
    return this.projects.list(user);
  }

  @Post()
  @RequirePermissions(PermissionKey.PROJECTS_WRITE)
  create(@Body() dto: CreateProjectDto) {
    return this.projects.create(dto);
  }

  @Get(':id')
  @RequirePermissions(PermissionKey.PROJECTS_READ)
  get(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.projects.get(id, user);
  }

  @Put(':id')
  @RequirePermissions(PermissionKey.PROJECTS_WRITE)
  update(
    @Param('id') id: string,
    @Body() dto: UpdateProjectDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.projects.update(id, dto, user);
  }
}
