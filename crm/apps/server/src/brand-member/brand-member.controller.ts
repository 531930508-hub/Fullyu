import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Patch,
  Post,
  Query,
  Req,
  UseGuards
} from '@nestjs/common';
import {
  BrandMemberGuard,
  type BrandMemberRequest
} from './brand-member.guard';
import {
  BrandMemberService,
  type CardsQuery,
  type IssueInput,
  type MeQuery,
  type ProfileInput,
  type QuoteInput,
  type RefundInput,
  type RevokeBundleInput,
  type TicketInput
} from './brand-member.service';

/**
 * 三端（时叙 / 在场 / 轻疗）品牌会员入口。
 * 路径不含 /api：全局前缀会补上，签名按含 /api 的完整 originalUrl 计算。
 */
@Controller('v1/brand-member')
@UseGuards(BrandMemberGuard)
export class BrandMemberController {
  constructor(private readonly service: BrandMemberService) {}

  @Get('me')
  me(@Query() query: MeQuery, @Req() req: BrandMemberRequest) {
    return this.service.me(query, req.fy!);
  }

  @Get('products')
  products() {
    return this.service.products();
  }

  /** 卡账本增量下发：业务端会员卡对账用，只含本业务有身份的会员。 */
  @Get('cards')
  cards(@Query() query: CardsQuery, @Req() req: BrandMemberRequest) {
    return this.service.cards(query, req.fy!);
  }

  /** 小程序「我的资料」编辑：昵称/头像/性别/生日以 CRM 为唯一归档。 */
  @Patch('profile')
  profile(@Body() body: ProfileInput, @Req() req: BrandMemberRequest) {
    return this.service.updateProfile(body, req.fy!);
  }

  @Post('quote')
  @HttpCode(201)
  quote(@Body() body: QuoteInput, @Req() req: BrandMemberRequest) {
    return this.service.quote(body, req.fy!);
  }

  @Post('issue')
  @HttpCode(201)
  issue(
    @Body() body: IssueInput,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: BrandMemberRequest
  ) {
    return this.service.issue(body, req.fy!, idempotencyKey);
  }

  @Post('refund')
  @HttpCode(201)
  refund(
    @Body() body: RefundInput,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: BrandMemberRequest
  ) {
    return this.service.refund(body, req.fy!, idempotencyKey);
  }

  /** 联合权益整单退款：撤卡不退款（资金由销售方原路退回）。 */
  @Post('bundle-revoke')
  @HttpCode(201)
  revokeBundle(
    @Body() body: RevokeBundleInput,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: BrandMemberRequest
  ) {
    return this.service.revokeBundle(body, req.fy!, idempotencyKey);
  }

  @Post('game/ticket')
  @HttpCode(201)
  ticket(@Body() body: TicketInput, @Req() req: BrandMemberRequest) {
    return this.service.gameTicket(body, req.fy!);
  }
}
