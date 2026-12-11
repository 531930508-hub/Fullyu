import { Module } from '@nestjs/common'
import { JointBenefitHookController } from './joint-benefit-hook.controller'
import { JointBenefitService } from './joint-benefit.service'

@Module({
  controllers: [JointBenefitHookController],
  providers: [JointBenefitService],
  exports: [JointBenefitService],
})
export class JointBenefitModule {}