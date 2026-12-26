import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { StaffGuard } from '../auth/staff.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePerm, Staff } from '../auth/decorators';
import { parseInput } from '../common/zod';
import type { StaffContext } from '../common/auth.types';
import { EmployeesService } from '../employees/employees.service';

const listSchema = z.object({
  status: z.string().optional(),
  storeId: z.string().optional(),
  keyword: z.string().max(30).optional()
});

const inviteSchema = z.object({
  phone: z.string().trim().regex(/^1[3-9]\d{9}$/, '手机号格式不正确'),
  storeIds: z.array(z.string().min(1)).min(1, '请至少选择一家门店'),
  expiresInDays: z.number().int().min(1).max(30).optional()
});

const approveSchema = z.object({
  hireDate: z.string().optional(),
  storeIds: z.array(z.string().min(1)).optional(),
  userId: z.string().nullable().optional()
});

const statusSchema = z.object({
  status: z.enum(['active', 'suspended', 'left']),
  reason: z.string().max(200).optional(),
  clearFutureShifts: z.boolean().optional()
});

const bindingSchema = z.object({ userId: z.string().nullable() });

const updateSchema = z.object({
  realName: z.string().trim().min(1).max(30).optional(),
  nickname: z.string().trim().optional(),
  nicknameEn: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  gender: z.union([z.literal(1), z.literal(2)]).optional(),
  birthday: z.string().trim().optional(),
  idNumber: z.string().trim().optional(),
  bankAccount: z.string().trim().optional(),
  uniformSize: z.string().trim().optional(),
  shoeSize: z.string().trim().optional(),
  residenceType: z.enum(['dorm', 'self']).optional(),
  address: z.string().trim().max(120, '常住地址最多 120 个字').optional(),
  businessLine: z.enum(['teahour', 'qingliao', 'presence', 'other']).optional(),
  storeIds: z.array(z.string().min(1)).min(1).optional()
});

@Controller('admin/employees')
@UseGuards(StaffGuard, PermissionsGuard)
export class EmployeesController {
  constructor(private readonly employees: EmployeesService) {}

  @Get()
  @RequirePerm('hr:view')
  list(@Staff() staff: StaffContext, @Query() query: unknown) {
    return this.employees.list(staff, parseInput(listSchema, query));
  }

  @Get('accounts')
  @RequirePerm('hr:edit')
  accounts(@Staff() staff: StaffContext) {
    return this.employees.accounts(staff);
  }

  @Get('invites')
  @RequirePerm('hr:view')
  invites(@Staff() staff: StaffContext) {
    return this.employees.listInvites(staff);
  }

  // 必须声明在 @Get(':id') 之前，否则 export 会被当成员工 id。
  @Get('export')
  @RequirePerm('hr:view')
  exportRows(@Staff() staff: StaffContext, @Query() query: unknown) {
    return this.employees.exportRows(staff, parseInput(listSchema, query));
  }

  @Post('invites')
  @RequirePerm('hr:edit')
  createInvite(@Staff() staff: StaffContext, @Body() body: unknown) {
    return this.employees.createInvite(staff, parseInput(inviteSchema, body));
  }

  @Post('invites/:id/revoke')
  @RequirePerm('hr:edit')
  revoke(@Staff() staff: StaffContext, @Param('id') id: string) {
    return this.employees.revokeInvite(staff, id);
  }

  @Get(':id')
  @RequirePerm('hr:view')
  detail(@Staff() staff: StaffContext, @Param('id') id: string) {
    return this.employees.detail(staff, id);
  }

  @Get(':id/documents/:kind')
  @RequirePerm('hr:sensitive')
  async document(
    @Staff() staff: StaffContext,
    @Param('id') id: string,
    @Param('kind') kind: string,
    @Res() res: Response
  ) {
    const file = await this.employees.document(staff, id, kind);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Length', String(file.sizeBytes));
    res.setHeader('Content-Disposition', `inline; filename="${file.filename}"`);
    // 证件照不进任何缓存：每次打开都要重新鉴权。
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    file.stream().pipe(res);
  }

  @Post(':id/approve')
  // 审核要核对证件照片，权限跟「看证件」一致；店长只做邀请与状态维护。
  @RequirePerm('hr:sensitive')
  approve(@Staff() staff: StaffContext, @Param('id') id: string, @Body() body: unknown) {
    return this.employees.approve(staff, id, parseInput(approveSchema, body));
  }

  @Delete(':id')
  @RequirePerm('hr:edit')
  remove(@Staff() staff: StaffContext, @Param('id') id: string) {
    return this.employees.remove(staff, id);
  }

  @Patch(':id')
  @RequirePerm('hr:edit')
  update(@Staff() staff: StaffContext, @Param('id') id: string, @Body() body: unknown) {
    // 身份证/银行卡另外要求 hr:sensitive，在 service 内校验。
    return this.employees.update(staff, id, parseInput(updateSchema, body));
  }

  @Patch(':id/status')
  @RequirePerm('hr:edit')
  status(@Staff() staff: StaffContext, @Param('id') id: string, @Body() body: unknown) {
    return this.employees.changeStatus(staff, id, parseInput(statusSchema, body));
  }

  @Patch(':id/binding')
  @RequirePerm('hr:edit')
  binding(@Staff() staff: StaffContext, @Param('id') id: string, @Body() body: unknown) {
    return this.employees.bind(staff, id, parseInput(bindingSchema, body).userId ?? null);
  }
}