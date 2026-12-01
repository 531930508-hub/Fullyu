import { Controller, Get, Query } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { AdminAuth } from '../../common/decorators/admin-auth.decorator'
import { IntercompanyService } from './services/intercompany.service'

@ApiTags('集团财务-公司间往来')
@Controller('finance/group/intercompany')
export class IntercompanyController {
  constructor(private readonly intercompanyService: IntercompanyService) {}

  @Get()
  @AdminAuth('finance:group:view')
  @ApiOperation({ summary: '公司间往来矩阵与明细' })
  async overview(@Query('month') month?: string) {
    return this.intercompanyService.overview(month)
  }
}