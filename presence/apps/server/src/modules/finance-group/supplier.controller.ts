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

  @Get(':id')
  @AdminAuth('finance:group:view')
  @ApiOperation({ summary: '供应商详情（流水/发票）' })
  async detail(@Param('id') id: string) {
    return this.supplierService.detail(id)
  }

  @Patch(':id')
  @AdminAuth('finance:group:settings')
  @ApiOperation({ summary: '维护供应商类型与合同状态' })
  async update(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: { type?: FgSupplierType; contractStatus?: string; note?: string },
  ) {
    return this.supplierService.update(id, body)
  }
}
