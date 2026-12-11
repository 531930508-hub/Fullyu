import { Module } from '@nestjs/common';
import { CouponsModule } from '../coupons/coupons.module';
import { JointBenefitHookController } from './joint-benefit-hook.controller';
import { JointBenefitService } from './joint-benefit.service';

@Module({
  imports: [CouponsModule],
  controllers: [JointBenefitHookController],
  providers: [JointBenefitService],
  exports: [JointBenefitService]
})
export class JointBenefitModule {}