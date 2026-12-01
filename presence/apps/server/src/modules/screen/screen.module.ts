import { Module } from '@nestjs/common'
import { ScreenController } from './screen.controller'
import { ScreenPlayController } from './screen-play.controller'
import { ScreenService } from './screen.service'

@Module({
  controllers: [ScreenController, ScreenPlayController],
  providers: [ScreenService],
})
export class ScreenModule {}