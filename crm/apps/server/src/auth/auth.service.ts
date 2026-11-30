import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { PrismaService } from '../common/prisma.service';
import { StaffService } from './staff.service';
import { badRequest, unauthorized } from '../common/errors';
import { audit } from '../common/audit';
import type { StaffContext } from '../common/auth.types';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly staffService: StaffService
  ) {}

  async login(username: string, password: string) {
    const row = await this.prisma.staff.findUnique({ where: { username: (username || '').trim() } });
    if (!row || !bcrypt.compareSync(password || '', row.passwordHash)) {
      throw unauthorized('账号或密码不正确');
    }
    if (!row.active) throw unauthorized('账号已停用，请联系管理员');
    const staff = await this.staffService.load(row.id);
    if (!staff) throw unauthorized('账号不存在');
    const token = await this.jwt.signAsync(
      { kind: 'staff', sub: staff.id, ver: row.tokenVersion },
      { expiresIn: '12h' }
    );
    await audit(this.prisma, {
      actor: staff,
      action: '登录后台',
      target: staff.username,
      detail: staff.name
    });
    return { token, staff: this.serialize(staff) };
  }

  /**
   * 自助修改密码：校验原密码后生效。
   * tokenVersion +1 让该账号所有设备上的旧登录（含当前这次）一起失效，必须重新登录。
   */
  async changePassword(staff: StaffContext, oldPassword: string, newPassword: string) {
    if (!oldPassword) throw badRequest('请填写原密码');
    if (!newPassword) throw badRequest('请填写新密码');
    if (newPassword.length > 72) throw badRequest('新密码不能超过 72 位');

    const row = await this.prisma.staff.findUnique({ where: { id: staff.id } });
    if (!row) throw unauthorized('账号不存在');
    if (!bcrypt.compareSync(oldPassword, row.passwordHash)) throw badRequest('原密码不正确');
    if (oldPassword === newPassword) throw badRequest('新密码不能与原密码相同');

    await this.prisma.staff.update({
      where: { id: staff.id },
      data: { passwordHash: bcrypt.hashSync(newPassword, 10), tokenVersion: { increment: 1 } }
    });
    await audit(this.prisma, {
      actor: staff,
      action: '修改密码',
      target: `${row.name}（${row.username}）`,
      detail: '旧登录状态已失效'
    });
    return { ok: true };
  }

  serialize(staff: { id: string; name: string; username: string; perms: Set<string> }) {
    return {
      id: staff.id,
      name: staff.name,
      username: staff.username,
      perms: [...staff.perms].sort()
    };
  }
}
