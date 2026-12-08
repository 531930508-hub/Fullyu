import { Module } from '@nestjs/common'
import { SettlementService } from './settlement.service'
import { SettlementController } from './settlement.controller'

import { TeacherFeesService } from './teacher-fees.service'
import { TeacherFeesController, TeacherOwnFeesController } from './teacher-fees.controller'
import { TeacherFeesTasks } from './teacher-fees.tasks'

@Module({
  controllers: [SettlementController, TeacherFeesController, TeacherOwnFeesController],
  providers: [SettlementService, TeacherFeesService, TeacherFeesTasks],
  exports: [SettlementService, TeacherFeesService],
})
export class SettlementModule {}
