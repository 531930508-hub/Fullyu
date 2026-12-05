import { IsOptional, IsString, Matches } from 'class-validator'

const PERIOD_PATTERN = /^\d{4}-(0[1-9]|1[0-2])(\.\.\d{4}-(0[1-9]|1[0-2]))?$/

export class ReportQueryDto {
  @IsOptional()
  @Matches(PERIOD_PATTERN, { message: '期间格式应为 YYYY-MM 或 YYYY-MM..YYYY-MM' })
  period?: string

  @IsOptional()
  @IsString()
  entityCode?: string
}

export class ReportDetailQueryDto extends ReportQueryDto {
  @IsOptional()
  @IsString()
  lineKey?: string

  @IsOptional()
  @IsString()
  category?: string
}