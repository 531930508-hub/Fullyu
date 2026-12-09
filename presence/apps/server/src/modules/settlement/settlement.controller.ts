import { Controller, Get, Put, Body, Param, Query } from '@nestjs/common'
import { ApiTags, ApiOperation } from '@nestjs/swagger'
import { SettlementService } from './settlement.service'
import { AdminAuth } from '../../common/decorators/admin-auth.decorator'

/** 历史结算记录：只读查询 + 单笔人工调整（新账单在 /teacher-fees 下） */
@ApiTags('结算（历史）')
@Controller('settlements')
export class SettlementController {
  constructor(private readonly settlementService: SettlementService) {}

  @Get()
  @AdminAuth('settlement:view')
  @ApiOperation({ summary: '历史结算列表' })
  async list(@Query('trainerId') trainerId?: string, @Query('courseId') courseId?: string) {
    return this.settlementService.list({ trainerId, courseId })
  }

  @Put(':id/adjust')
  @AdminAuth('settlement:create')
  @ApiOperation({ summary: '人工调整历史结算' })
  async adjust(@Param('id') id: string, @Body() body: { adjustedAmount: number; adjustNote: string }) {
    return this.settlementService.adjust(id, body)
  }
}