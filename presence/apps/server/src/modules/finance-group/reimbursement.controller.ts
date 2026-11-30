import { Body, Controller, Get, Param, Patch, Query, Request } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { AdminAuth } from '../../common/decorators/admin-auth.decorator'
import { ReimbursementService } from './services/reimbursement.service'

@ApiTags('集团财务-报销管理')
@Controller('finance/group/reimbursements')
export class ReimbursementController {
  constructor(private readonly reimbursementService: ReimbursementService) {}

  @Get()
  @AdminAuth('finance:group:view')
  @ApiOperation({ summary: '报销台账' })
  async list(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('month') month?: string,
    @Query('entityCode') entityCode?: string,
    @Query('handler') handler?: string,
    @Query('status') status?: string,
    @Query('paymentStatus') paymentStatus?: string,
    @Query('invoiceStatus') invoiceStatus?: string,
    @Query('direction') direction?: string,
    @Query('keyword') keyword?: string,
    @Query('problemOnly') problemOnly?: string,
  ) {
    return this.reimbursementService.list({
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 20,
      month,
      entityCode,
      handler,
      status,
      paymentStatus,
      invoiceStatus,
      direction,
      keyword,
      problemOnly: problemOnly === 'true' || problemOnly === '1',
    })
  }

  @Get('summary')
  @AdminAuth('finance:group:view')
  async summary(@Query('month') month?: string) {
    return this.reimbursementService.summary(month)
  }

  @Get(':id')
  @AdminAuth('finance:group:view')
  @ApiOperation({ summary: '报销详情（含银行/发票候选）' })
  async detail(@Param('id') id: string) {
    return this.reimbursementService.detail(id)
  }

  @Patch(':id/account')
  @AdminAuth('finance:group:match')
  @ApiOperation({ summary: '调整报销入账科目' })
  async updateAccount(
    @Request() req: any,
    @Param('id') id: string,
    @Body() body: { accountCode: string; note?: string },
  ) {
    return this.reimbursementService.updateAccount(id, body.accountCode, {
      adminId: req.user?.adminId,
      username: req.user?.username || 'unknown',
    }, body.note)
  }
}
