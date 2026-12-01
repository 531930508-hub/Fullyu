import { Controller, Get, Query } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { AdminAuth } from '../../common/decorators/admin-auth.decorator'
import { PnlService } from './services/pnl.service'

@ApiTags('集团财务-损益看板')
@Controller('finance/group/pnl')
export class PnlController {
  constructor(private readonly pnlService: PnlService) {}

  @Get()
  @AdminAuth('finance:group:view')
  @ApiOperation({ summary: '按主体管理口径与现金口径损益' })
  async board(@Query('period') period?: string) {
    return this.pnlService.board(period)
  }

  @Get('detail')
  @AdminAuth('finance:group:view')
  @ApiOperation({ summary: '损益明细下钻' })
  async detail(
    @Query('period') period?: string,
    @Query('entityCode') entityCode?: string,
    @Query('category') category?: string,
  ) {
    return this.pnlService.detail({ period, entityCode, category })
  }
}