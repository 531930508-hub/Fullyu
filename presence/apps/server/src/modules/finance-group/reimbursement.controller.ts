import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Request } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { AdminAuth } from '../../common/decorators/admin-auth.decorator'
import {
  ManualReimbursementInput,
  PayeeInput,
  ReimbursementService,
} from './services/reimbursement.service'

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
    @Query('origin') origin?: string,
    @Query('payeeType') payeeType?: string,
    @Query('expenseNature') expenseNature?: string,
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
      origin,
      payeeType,
      expenseNature,
    })
  }

  @Get('summary')
  @AdminAuth('finance:group:view')
  async summary(@Query('month') month?: string) {
    return this.reimbursementService.summary(month)
  }

  @Post()
  @AdminAuth('finance:group:import')
  @ApiOperation({ summary: '手工新增报销' })
  async create(@Request() req: any, @Body() body: ManualReimbursementInput) {
    return this.reimbursementService.createManual(body, {
      adminId: req.user?.adminId,
      username: req.user?.username || 'unknown',
    })
  }

  @Get(':id')
  @AdminAuth('finance:group:view')
  @ApiOperation({ summary: '报销详情（含银行/发票候选）' })
  async detail(@Param('id') id: string) {
    return this.reimbursementService.detail(id)
  }

  @Patch(':id')
  @AdminAuth('finance:group:import')
  @ApiOperation({ summary: '编辑手工报销' })
  async update(@Request() req: any, @Param('id') id: string, @Body() body: Partial<ManualReimbursementInput>) {
    return this.reimbursementService.updateManual(id, body, {
      adminId: req.user?.adminId,
      username: req.user?.username || 'unknown',
    })
  }

  @Delete(':id')
  @AdminAuth('finance:group:import')
  @ApiOperation({ summary: '删除手工报销' })
  async remove(@Request() req: any, @Param('id') id: string) {
    return this.reimbursementService.deleteManual(id, {
      adminId: req.user?.adminId,
      username: req.user?.username || 'unknown',
    })
  }

  @Patch(':id/payee')
  @AdminAuth('finance:group:match')
  @ApiOperation({ summary: '设置垫资员工或对公供应商收款对象' })
  async payee(@Request() req: any, @Param('id') id: string, @Body() body: PayeeInput) {
    return this.reimbursementService.updatePayee(id, body, {
      adminId: req.user?.adminId,
      username: req.user?.username || 'unknown',
    })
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
