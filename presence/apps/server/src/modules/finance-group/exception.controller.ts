import { Body, Controller, Get, Param, Patch, Post, Query, Request } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { AdminAuth } from '../../common/decorators/admin-auth.decorator'
import { ExceptionService } from './services/exception.service'

@ApiTags('集团财务-异常池')
@Controller('finance/group/exceptions')
export class ExceptionController {
  constructor(private readonly exceptionService: ExceptionService) {}

  @Get()
  @AdminAuth('finance:group:view')
  @ApiOperation({ summary: '异常与待确认口径清单' })
  async list(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('status') status?: string,
    @Query('category') category?: string,
    @Query('owner') owner?: string,
    @Query('keyword') keyword?: string,
  ) {
    return this.exceptionService.list({
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 20,
      status,
      category,
      owner,
      keyword,
    })
  }

  @Get('summary')
  @AdminAuth('finance:group:view')
  async summary() {
    return this.exceptionService.summary()
  }

  @Post()
  @AdminAuth('finance:exception:manage')
  @ApiOperation({ summary: '登记异常' })
  async create(@Request() req: any, @Body() body: any) {
    return this.exceptionService.create(body, {
      adminId: req.user?.adminId,
      username: req.user?.username || 'unknown',
    })
  }

  @Patch(':id')
  @AdminAuth('finance:exception:manage')
  @ApiOperation({ summary: '更新/关闭异常' })
  async update(@Request() req: any, @Param('id') id: string, @Body() body: any) {
    return this.exceptionService.update(id, body, {
      adminId: req.user?.adminId,
      username: req.user?.username || 'unknown',
    })
  }
}
