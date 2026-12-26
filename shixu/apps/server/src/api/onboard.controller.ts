import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { z } from 'zod';
import { parseInput } from '../common/zod';
import { EmployeesService } from '../employees/employees.service';

const photoSchema = z.object({
  // 手机端先压到 1600px / JPEG，单张 3MB 上限；整包仍受 BODY_LIMIT 6mb 约束。
  base64: z.string().min(1).max(4_200_000),
  contentType: z.enum(['image/jpeg', 'image/jpg', 'image/png', 'image/webp'])
});

const submitSchema = z.object({
  realName: z.string().trim().min(1, '请填写真实姓名').max(30, '真实姓名最多 30 个字'),
  nickname: z.string().trim().regex(/^[\u4e00-\u9fa5]{2}$/, '花名必须是两个汉字'),
  nicknameEn: z
    .string()
    .trim()
    .regex(/^[A-Za-z][A-Za-z .'-]{0,29}$/, '花名英文需以字母开头，最多 30 位'),
  phone: z.string().trim().regex(/^1[3-9]\d{9}$/, '手机号格式不正确'),
  gender: z.union([z.literal(1), z.literal(2)], {
    errorMap: () => ({ message: '请选择性别' })
  }),
  birthday: z.string().trim().min(1, '请填写生日'),
  idNumber: z.string().trim().min(18, '请填写 18 位身份证号').max(18, '身份证号应为 18 位'),
  bankAccount: z.string().trim().regex(/^\d{16,19}$/, '银行卡号应为 16–19 位数字'),
  uniformSize: z.enum(['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'], {
    errorMap: () => ({ message: '请选择衣服尺码' })
  }),
  shoeSize: z.enum(['34', '35', '36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46', '47'], {
    errorMap: () => ({ message: '请选择鞋码' })
  }),
  residenceType: z.enum(['dorm', 'self'], {
    errorMap: () => ({ message: '请选择住宿方式' })
  }),
  address: z.string().trim().max(120, '常住地址最多 120 个字').optional().default(''),
  businessLine: z.enum(['teahour', 'qingliao', 'presence', 'other'], {
    errorMap: () => ({ message: '请选择所属业务' })
  }),
  idFront: photoSchema,
  idBack: photoSchema,
  consent: z.literal(true, { errorMap: () => ({ message: '请先同意个人信息采集说明' }) })
});

@Controller('onboard')
export class OnboardController {
  constructor(private readonly employees: EmployeesService) {}

  @Get(':token')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  info(@Param('token') token: string) {
    return this.employees.onboardInfo(token);
  }

  @Post(':token')
  @UseGuards(ThrottlerGuard)
  // 集成用例在同一 IP 上会连续提交多次，测试进程放宽；生产/预发仍是 5 次/分钟。
  @Throttle({ default: { limit: process.env.JEST_WORKER_ID ? 1000 : 5, ttl: 60_000 } })
  submit(@Param('token') token: string, @Body() body: unknown) {
    return this.employees.onboardSubmit(token, parseInput(submitSchema, body));
  }
}