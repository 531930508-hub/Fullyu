import { Module } from '@nestjs/common';
import { CatalogService } from './catalog.service';
import { PromotionsModule } from '../promotions/promotions.module';

@Module({
  imports: [PromotionsModule],
  providers: [CatalogService],
  exports: [CatalogService]
})
export class CatalogModule {}
