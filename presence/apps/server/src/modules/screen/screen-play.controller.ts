import { Controller, Get, Param, Query } from '@nestjs/common'
import { ApiTags, ApiOperation } from '@nestjs/swagger'
import { ScreenService } from './screen.service'

/** 播放端接口：仅凭播放密钥（?k=）访问，不依赖后台登录态 */
@ApiTags('门店大屏·播放')
@Controller('screen')
export class ScreenPlayController {
  constructor(private readonly screenService: ScreenService) {}

  @Get('screens/:id/playlist')
  @ApiOperation({ summary: '播放媒体列表（播放密钥）' })
  playlist(@Param('id') id: string, @Query('k') k: string) {
    return this.screenService.getPlaylist(id, String(k || ''))
  }

  @Get('screens/:id/board')
  @ApiOperation({ summary: '课程看板数据（播放密钥）' })
  board(@Param('id') id: string, @Query('k') k: string) {
    return this.screenService.getBoard(id, String(k || ''))
  }
}