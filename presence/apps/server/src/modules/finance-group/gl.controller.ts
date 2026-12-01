import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Request } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { AdminAuth } from '../../common/decorators/admin-auth.decorator'
import { GlVoucherService, VoucherInput } from './services/gl-voucher.service'

@ApiTags('集团财务-总账凭证')
@Controller('finance/group/gl/vouchers')
export class GlVoucherController {
  constructor(private readonly voucherService: GlVoucherService) {}

  @Get()
  @AdminAuth('finance:voucher:generate')
  @ApiOperation({ summary: '手工凭证列表' })
  async list(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('period') period?: string,
    @Query('status') status?: string,
    @Query('sourceType') sourceType?: string,
    @Query('entityCode') entityCode?: string,
    @Query('keyword') keyword?: string,
  ) {
    return this.voucherService.list({
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 20,
      period,
      status,
      sourceType,
      entityCode,
      keyword,
    })
  }

  @Get('summary')
  @AdminAuth('finance:voucher:generate')
  @ApiOperation({ summary: '凭证中心汇总' })
  async summary() {
    return this.voucherService.summary()
  }

  @Get('suggestions')
  @AdminAuth('finance:voucher:generate')
  @ApiOperation({ summary: '建议凭证汇总（报销科目规则）' })
  async suggestions(@Query('period') period?: string, @Query('entityCode') entityCode?: string) {
    return this.voucherService.suggestions({ period, entityCode })
  }

  @Get('export')
  @AdminAuth('finance:voucher:export')
  @ApiOperation({ summary: '导出凭证 Excel（核对稿）' })
  async exportExcel(
    @Query('period') period?: string,
    @Query('entityCode') entityCode?: string,
    @Query('sourceType') sourceType?: string,
    @Query('status') status?: string,
  ) {
    return this.voucherService.exportExcel({ period, entityCode, sourceType, status })
  }

  @Get(':id')
  @AdminAuth('finance:voucher:generate')
  async detail(@Param('id') id: string) {
    return this.voucherService.detail(id)
  }

  @Post()
  @AdminAuth('finance:voucher:generate')
  @ApiOperation({ summary: '新建手工凭证（暂存）' })
  async create(@Request() req: any, @Body() body: VoucherInput) {
    return this.voucherService.create(body, {
      adminId: req.user?.adminId,
      username: req.user?.username || 'unknown',
    })
  }

  @Patch(':id')
  @AdminAuth('finance:voucher:generate')
  @ApiOperation({ summary: '编辑暂存凭证' })
  async update(@Request() req: any, @Param('id') id: string, @Body() body: VoucherInput) {
    return this.voucherService.update(id, body, {
      adminId: req.user?.adminId,
      username: req.user?.username || 'unknown',
    })
  }

  @Delete(':id')
  @AdminAuth('finance:voucher:generate')
  async remove(@Request() req: any, @Param('id') id: string) {
    return this.voucherService.remove(id, {
      adminId: req.user?.adminId,
      username: req.user?.username || 'unknown',
    })
  }

  @Post(':id/confirm')
  @AdminAuth('finance:voucher:confirm')
  @ApiOperation({ summary: '确认凭证' })
  async confirm(@Request() req: any, @Param('id') id: string) {
    return this.voucherService.confirm(id, {
      adminId: req.user?.adminId,
      username: req.user?.username || 'unknown',
    })
  }

  @Post(':id/export')
  @AdminAuth('finance:voucher:export')
  @ApiOperation({ summary: '推送金蝶（凭证保存）' })
  async export(@Request() req: any, @Param('id') id: string) {
    return this.voucherService.exportToKingdee(id, {
      adminId: req.user?.adminId,
      username: req.user?.username || 'unknown',
    })
  }
}