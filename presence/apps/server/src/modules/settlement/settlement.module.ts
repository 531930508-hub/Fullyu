import { Module } from '@nestjs/common'

import { TeacherFeesService } from './teacher-fees.service'
import { TeacherFeesController, TeacherOwnFeesController } from './teacher-fees.controller'
import { TeacherFeesTasks } from './teacher-fees.tasks'

@Module({
  controllers: [TeacherFeesController, TeacherOwnFeesController],
  providers: [TeacherFeesService, TeacherFeesTasks],
  exports: [TeacherFeesService],
})
export class SettlementModule {}
