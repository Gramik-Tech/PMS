import { IsInt, IsOptional, IsString, Min } from 'class-validator';

export class UploadMyScreenshotDto {
  @IsString()
  imageBase64!: string;

  @IsOptional()
  @IsString()
  contentType?: string;

  @IsOptional()
  @IsString()
  taskId?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  width?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  height?: number;
}
