import { Body, Controller, Get, Param, Patch, Query, Request } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { FgSupplierType } from '@prisma/client'
import { AdminAuth } from '../../common/decorators/admin-auth.decorator'
import { SupplierService } from './services/supplier.service'

@ApiTags('集团财务-供应商')
@Controller('finance/group/suppliers')
export class SupplierController {
  constructor(private readonly supplierService: SupplierService) {}

  @Get()
  @AdminAuth('finance:group:view')
  @ApiOperation({ summary: '供应商支付汇总' })
  async list(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('keyword') keyword?: string,
    @Query('type') type?: FgSupplierType,
    @Query('relatedParty') relatedParty?: string,
    @Query('contractStatus') contractStatus?: string,
  ) {
    return this.supplierService.list({
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 20,
      keyword,
      type,
      relatedParty: relatedParty === 'true' || relatedParty === '1',
      contractStatus,
    })
  }

  @Get('monthly')
  @AdminAuth('finance:group:view')
  @ApiOperation({ summary: '月结供应商对账总览' })
  async monthly(@Query('period') period: string) {
    return this.supplierService.monthlyOverview(period)
  }

  @Get('direct-payments')
  @AdminAuth('finance:group:view')
  @ApiOperation({ summary: '对公直付（费用化/进成本）' })
  async directPayments(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('period') period?: string,
    @Query('expenseNature') expenseNature?: string,
    @Query('keyword') keyword?: string,
  ) {
    return this.supplierService.directPayments({
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 20,
      period,
      expenseNature,
      keyword,
    })
  }

  @Get(':id')
  @AdminAuth('finance:group:view')
  @ApiOperation({ summary: '供应商详情（流水/发票）' })
  async detail(@Param('id') id: string) {
    return this.supplierService.detail(id)
  }

  @Get(':id/monthly')
  @AdminAuth('finance:group:view')
  @ApiOperation({ summary: '供应商月结明细对账' })
  async monthlySupplier(@Param('id') id: string, @Query('period') period: string) {
    return this.supplierService.monthlyDetail(id, period)
  }

  @Patch(':id')
  @AdminAuth('finance:group:settings')
  @ApiOperation({ summary: '维护供应商类型、合同与结算设置' })
  async update(
    @Request() req: any,
    @Param('id') id: string,
    @Body()
    body: {
      type?: FgSupplierType
      contractStatus?: string
      note?: string
      settlementMode?: 'OTHER' | 'PER_ORDER' | 'MONTHLY'
      settlementDay?: number | null
      billingCycle?: string | null
      defaultExpenseNature?: 'EXPENSE' | 'COST' | null
    },
  ) {
    return this.supplierService.update(id, body)
  }
}
