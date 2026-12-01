import { BadRequestException, Body, Controller, Get, Param, Post, Query, Request } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { FgDataset } from '@prisma/client'
import { AdminAuth } from '../../common/decorators/admin-auth.decorator'
import { ImportService } from './services/import.service'
import { MetaService } from './services/meta.service'
import { OverviewService } from './services/overview.service'

@ApiTags('集团财务-总览与导入')
@Controller('finance/group')
export class FinanceGroupController {
  constructor(
    private readonly overviewService: OverviewService,
    private readonly metaService: MetaService,
    private readonly importService: ImportService,
  ) {}

  @Get('overview')
  @AdminAuth('finance:group:view')
  @ApiOperation({ summary: '集团财务总览' })
  async overview(@Query('month') month?: string) {
    return this.overviewService.overview(month)
  }

  @Get('meta/entities')
  @AdminAuth('finance:group:view')
  async entities() {
    return this.metaService.entities()
  }

  @Get('meta/stores')
  @AdminAuth('finance:group:view')
  async stores() {
    return this.metaService.stores()
  }

  @Get('meta/accounts')
  @AdminAuth('finance:group:view')
  async accounts(@Query('keyword') keyword?: string, @Query('limit') limit?: string) {
    return this.metaService.accounts(keyword, limit ? Number(limit) : 50)
  }

  @Get('meta/employees')
  @AdminAuth('finance:group:view')
  async employees(@Query('keyword') keyword?: string, @Query('limit') limit?: string) {
    return this.metaService.employees(keyword, limit ? Number(limit) : 50)
  }

  @Get('meta/suppliers')
  @AdminAuth('finance:group:view')
  async suppliers(@Query('keyword') keyword?: string, @Query('limit') limit?: string) {
    return this.metaService.suppliers(keyword, limit ? Number(limit) : 50)
  }

  @Get('meta/datasets')
  @AdminAuth('finance:group:view')
  async datasets() {
    return this.metaService.datasets()
  }

  @Get('meta/rules')
  @AdminAuth('finance:group:view')
  async rules() {
    return this.metaService.rules()
  }

  @Get('import/batches')
  @AdminAuth('finance:group:view')
  async batches(
    @Query('dataset') dataset?: FgDataset,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.metaService.batches({
      dataset,
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 20,
    })
  }

  @Post('import/:dataset')
  @AdminAuth('finance:group:import')
  @ApiOperation({ summary: '上传 Excel 导入（base64）' })
  async import(
    @Request() req: any,
    @Param('dataset') dataset: FgDataset,
    @Body()
    body: {
      fileName: string
      base64: string
      supplierId?: string
      period?: string
      businessLine?: string
      entityCode?: string
    },
  ) {
    if (!Object.values(FgDataset).includes(dataset)) {
      throw new BadRequestException(`不支持的数据集：${dataset}`)
    }
    if (!body?.base64) throw new BadRequestException('缺少文件内容')
    return this.importService.import(dataset, body.fileName, body.base64, req.user?.username || 'unknown', {
      supplierId: body.supplierId,
      period: body.period,
      businessLine: body.businessLine,
      entityCode: body.entityCode,
    })
  }
}
