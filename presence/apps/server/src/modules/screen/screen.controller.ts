import { Body, Controller, Delete, Get, Param, Post, Put } from '@nestjs/common'
import { ApiTags, ApiOperation } from '@nestjs/swagger'
import { AdminAuth } from '../../common/decorators/admin-auth.decorator'
import { ScreenService } from './screen.service'

@ApiTags('门店大屏·管理')
@Controller('screen')
export class ScreenController {
  constructor(private readonly screenService: ScreenService) {}

  @Get('screens')
  @AdminAuth('screen:content:view')
  @ApiOperation({ summary: '屏幕列表（含播放密钥）' })
  listScreens() {
    return this.screenService.listScreens()
  }

  @Put('screens/:id')
  @AdminAuth('screen:content:manage')
  @ApiOperation({ summary: '更新屏幕设置' })
  updateScreen(@Param('id') id: string, @Body() body: Record<string, any>) {
    return this.screenService.updateScreen(id, body)
  }

  @Post('screens/:id/rotate-token')
  @AdminAuth('screen:content:manage')
  @ApiOperation({ summary: '重置播放密钥' })
  rotateToken(@Param('id') id: string) {
    return this.screenService.rotateToken(id)
  }

  @Get('media')
  @AdminAuth('screen:content:view')
  @ApiOperation({ summary: '素材列表' })
  listMedia() {
    return this.screenService.listMedia()
  }

  @Post('media')
  @AdminAuth('screen:content:manage')
  @ApiOperation({ summary: '登记直传完成的素材' })
  createMedia(@Body() body: { key?: string; name?: string; type?: string; mimeType?: string; sizeBytes?: number }) {
    return this.screenService.createMedia(body)
  }

  @Delete('media/:id')
  @AdminAuth('screen:content:manage')
  @ApiOperation({ summary: '删除素材' })
  removeMedia(@Param('id') id: string) {
    return this.screenService.removeMedia(id)
  }

  @Get('screens/:id/items')
  @AdminAuth('screen:content:view')
  @ApiOperation({ summary: '播放列表' })
  listItems(@Param('id') id: string) {
    return this.screenService.listItems(id)
  }

  @Put('screens/:id/items')
  @AdminAuth('screen:content:manage')
  @ApiOperation({ summary: '整表保存播放列表' })
  saveItems(@Param('id') id: string, @Body('items') items: { mediaId: string; isActive?: boolean }[]) {
    return this.screenService.saveItems(id, items)
  }
}