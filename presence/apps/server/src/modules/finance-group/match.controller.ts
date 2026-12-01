import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Query, Request } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { FgMatchType } from '@prisma/client'
import { AdminAuth } from '../../common/decorators/admin-auth.decorator'
import { AutoMatchService } from './services/auto-match.service'
import { MatchingService } from './services/matching.service'

@ApiTags('集团财务-勾稽')
@Controller('finance/group/matches')
export class MatchController {
  constructor(
    private readonly matchingService: MatchingService,
    private readonly autoMatchService: AutoMatchService,
  ) {}

  @Get()
  @AdminAuth('finance:group:view')
  @ApiOperation({ summary: '勾稽批次列表' })
  async list(
    @Query('type') type?: FgMatchType,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('leftType') leftType?: string,
    @Query('leftId') leftId?: string,
    @Query('rightType') rightType?: string,
    @Query('rightId') rightId?: string,
    @Query('rule') rule?: string,
    @Query('keyword') keyword?: string,
    @Query('confidenceMin') confidenceMin?: string,
    @Query('createdBy') createdBy?: string,
  ) {
    return this.matchingService.list({
      type,
      status,
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 20,
      leftType,
      leftId,
      rightType,
      rightId,
      rule,
      keyword,
      confidenceMin: confidenceMin == null ? undefined : Number(confidenceMin),
      createdBy,
    })
  }

  @Get('summary')
  @AdminAuth('finance:group:view')
  async summary() {
    return this.matchingService.summary()
  }

  @Get('candidates')
  @AdminAuth('finance:group:view')
  @ApiOperation({ summary: '查询可勾稽对象' })
  async candidates(
    @Query('type') type: FgMatchType,
    @Query('leftType') leftType: string,
    @Query('leftId') leftId: string,
    @Query('rightType') rightType?: string,
    @Query('days') days?: string,
    @Query('keyword') keyword?: string,
    @Query('amountMin') amountMin?: string,
    @Query('amountMax') amountMax?: string,
  ) {
    if (!type || !leftType || !leftId) throw new BadRequestException('type / leftType / leftId 不能为空')
    return this.matchingService.candidates({
      type,
      leftType,
      leftId,
      rightType,
      days: days ? Number(days) : undefined,
      keyword,
      amountMin: amountMin == null ? undefined : Number(amountMin),
      amountMax: amountMax == null ? undefined : Number(amountMax),
    })
  }

  @Post('auto-suggest')
  @AdminAuth('finance:group:match')
  @ApiOperation({ summary: '生成系统勾稽建议' })
  async autoSuggest(@Body() body: { type?: FgMatchType; limit?: number }) {
    return this.matchingService.autoSuggest({ type: body?.type, limit: body?.limit })
  }

  @Post('auto-run')
  @AdminAuth('finance:group:match')
  @ApiOperation({ summary: '运行自动勾稽引擎（dryRun 只预览不落库）' })
  async autoRun(@Body() body: { dryRun?: boolean; replaceSuggestions?: boolean; mode?: FgMatchType | 'ALL' }) {
    return this.autoMatchService.run({
      dryRun: body?.dryRun !== false,
      replaceSuggestions: body?.replaceSuggestions !== false,
      mode: body?.mode || 'ALL',
    })
  }

  @Post('bulk-confirm')
  @AdminAuth('finance:group:match')
  @ApiOperation({ summary: '批量确认勾稽建议' })
  async bulkConfirm(@Request() req: any, @Body() body: { ids: string[] }) {
    return this.matchingService.bulkConfirm(body?.ids || [], {
      adminId: req.user?.adminId,
      username: req.user?.username || 'unknown',
    })
  }

  @Post()
  @AdminAuth('finance:group:match')
  @ApiOperation({ summary: '手工创建勾稽建议（支持多对多）' })
  async create(
    @Request() req: any,
    @Body() body: { type: FgMatchType; items: any[]; note?: string },
  ) {
    return this.matchingService.create(body, {
      adminId: req.user?.adminId,
      username: req.user?.username || 'unknown',
    })
  }

  @Get(':id')
  @AdminAuth('finance:group:view')
  async detail(@Param('id') id: string) {
    return this.matchingService.get(id)
  }

  @Post(':id/confirm')
  @AdminAuth('finance:group:match')
  @ApiOperation({ summary: '确认勾稽' })
  async confirm(@Request() req: any, @Param('id') id: string) {
    return this.matchingService.confirm(id, {
      adminId: req.user?.adminId,
      username: req.user?.username || 'unknown',
    })
  }

  @Post(':id/reject')
  @AdminAuth('finance:group:match')
  @ApiOperation({ summary: '驳回勾稽建议' })
  async reject(@Request() req: any, @Param('id') id: string) {
    return this.matchingService.reject(id, {
      adminId: req.user?.adminId,
      username: req.user?.username || 'unknown',
    })
  }

  @Post(':id/undo')
  @AdminAuth('finance:group:match')
  @ApiOperation({ summary: '撤销已确认的勾稽' })
  async undo(@Request() req: any, @Param('id') id: string, @Body() body: { reason?: string }) {
    return this.matchingService.undo(id, {
      adminId: req.user?.adminId,
      username: req.user?.username || 'unknown',
    }, body?.reason)
  }

  @Delete(':id')
  @AdminAuth('finance:group:match')
  @ApiOperation({ summary: '删除未确认的勾稽建议' })
  async remove(@Request() req: any, @Param('id') id: string) {
    return this.matchingService.remove(id, {
      adminId: req.user?.adminId,
      username: req.user?.username || 'unknown',
    })
  }
}
