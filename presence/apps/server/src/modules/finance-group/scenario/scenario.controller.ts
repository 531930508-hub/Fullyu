import { Body, Controller, Get, Post, Request } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { AdminAuth } from '../../../common/decorators/admin-auth.decorator'
import { ScenarioPreviewInput } from './scenario.types'
import { ScenarioVoucherService } from './scenario-voucher.service'

@ApiTags('集团财务-场景凭证')
@Controller('finance/group/gl/scenarios')
export class ScenarioVoucherController {
  constructor(private readonly scenarios: ScenarioVoucherService) {}

  @Get()
  @AdminAuth('finance:voucher:generate')
  @ApiOperation({ summary: '场景卡清单与状态' })
  async catalog() {
    return this.scenarios.catalog()
  }

  @Get('templates')
  @AdminAuth('finance:voucher:generate')
  @ApiOperation({ summary: '凭证模板清单' })
  async templates() {
    return this.scenarios.templates()
  }

  @Post('preview')
  @AdminAuth('finance:voucher:generate')
  @ApiOperation({ summary: '场景凭证预览与校验（不落库）' })
  async preview(@Body() body: ScenarioPreviewInput) {
    return this.scenarios.preview(body)
  }

  @Post('draft')
  @AdminAuth('finance:voucher:generate')
  @ApiOperation({ summary: '按已确认场景生成暂存凭证' })
  async draft(@Request() req: any, @Body() body: ScenarioPreviewInput) {
    return this.scenarios.createDraft(body, {
      adminId: req.user?.adminId,
      username: req.user?.username || 'unknown',
    })
  }
}