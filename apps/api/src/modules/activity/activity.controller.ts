import { Body, Controller, Get, Param, Post, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import { ActivityService } from './activity.service';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { UploadMyScreenshotDto } from './dto/activity.dto';

@Controller('activity')
export class ActivityController {
  constructor(private activity: ActivityService) {}

  @Get('me')
  me(@CurrentUser() user: AuthUser, @Query('date') date?: string) {
    return this.activity.myActivity(user, date);
  }

  @Post('me/screenshots')
  uploadScreenshot(@CurrentUser() user: AuthUser, @Body() dto: UploadMyScreenshotDto) {
    return this.activity.uploadMyScreenshot(user, dto);
  }

  @Get('me/screenshots/:id/preview')
  async preview(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const result = await this.activity.myScreenshotPreview(user, id);
    if (result.mode === 'redirect') {
      return res.redirect(result.url);
    }
    res.setHeader('Content-Type', result.contentType);
    result.file.stream.pipe(res);
  }
}
