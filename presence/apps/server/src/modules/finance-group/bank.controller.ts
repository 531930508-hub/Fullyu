import { Body, Controller, Get, Param, Patch, Query, Request } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { AdminAuth } from '../../common/decorators/admin-auth.decorator'
import { BankService } from './services/bank.service'

@ApiTags('集团财务-流水中心')
@Controller('finance/group/bank')
export class BankController {
  constructor(private readonly bankService: BankService) {}

  @Get()
  @AdminAuth('finance:group:view')
  @ApiOperation({ summary: '银行流水列表' })
  async list(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('entityCode') entityCode?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('direction') direction?: string,
    @Query('keyword') keyword?: string,
    @Query('counterpartyName') counterpartyName?: string,
    @Query('storeName') storeName?: string,
    @Query('matchStatus') matchStatus?: string,
    @Query('supplierId') supplierId?: string,
    @Query('minAmount') minAmount?: string,
    @Query('maxAmount') maxAmount?: string,
  ) {
    return this.bankService.list({
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 20,
      entityCode,
      dateFrom,
      dateTo,
      direction,
      keyword,
      counterpartyName,
      storeName,
      matchStatus,
      supplierId,
      minAmount: minAmount == null ? undefined : Number(minAmount),
      maxAmount: maxAmount == null ? undefined : Number(maxAmount),
    })
  }

  @Get(':id')
  @AdminAuth('finance:group:view')
  @ApiOperation({ summary: '银行流水详情' })
  async detail(@Param('id') id: string) {
    return this.bankService.detail(id)
  }

  @Patch(':id')
  @AdminAuth('finance:group:match')
  @ApiOperation({ summary: '修改流水分类/供应商' })
  async update(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: { category?: string; supplierId?: string | null },
  ) {
    return this.bankService.updateCategory(id, body, {
      adminId: req.user?.adminId,
      username: req.user?.username || 'unknown',
    })
  }
}
