/**
 * 员工敏感字段的加解密与脱敏。
 *
 * 只用于身份证号 / 银行卡号这类「必须能还原给财务看」的字段：
 * - AES-256-GCM，随机 12 字节 IV，密文格式 `v1:<iv>:<tag>:<ct>`（base64url）；
 * - 盲索引用 HMAC-SHA256，单独派生密钥，避免密文索引泄漏原文；
 * - 列表只出脱敏值，明文必须走 hr:sensitive 权限并写操作日志。
 */
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { employeePiiSecret } from '../config/config';

const VERSION = 'v1';
let cachedKey: Buffer | null = null;
let cachedIndexKey: Buffer | null = null;

const secret = (): string => employeePiiSecret();

const key = (): Buffer => {
  if (!cachedKey) cachedKey = createHash('sha256').update(`pii:${secret()}`).digest();
  return cachedKey;
};

const indexKey = (): Buffer => {
  if (!cachedIndexKey) cachedIndexKey = createHash('sha256').update(`index:${secret()}`).digest();
  return cachedIndexKey;
};

export function encryptPii(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [VERSION, iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), ciphertext.toString('base64url')].join(
    ':'
  );
}

export function decryptPii(payload: string): string {
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== VERSION) throw new Error('敏感信息密文格式不正确');
  const iv = Buffer.from(parts[1], 'base64url');
  const tag = Buffer.from(parts[2], 'base64url');
  const ciphertext = Buffer.from(parts[3], 'base64url');
  if (iv.length !== 12 || tag.length !== 16) throw new Error('敏感信息密文格式不正确');
  const decipher = createDecipheriv('aes-256-gcm', key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

/** 盲索引：同一原文得到同一结果，用于唯一性判断；不可逆。 */
export function hashPii(plain: string): string {
  return createHmac('sha256', indexKey()).update(plain).digest('hex');
}

export function maskIdNumber(value: string): string {
  if (!value) return '';
  if (value.length <= 10) return `${value.slice(0, 1)}****`;
  return `${value.slice(0, 6)}${'*'.repeat(Math.max(value.length - 10, 4))}${value.slice(-4)}`;
}

export function maskBankAccount(value: string): string {
  if (!value) return '';
  if (value.length <= 4) return '****';
  return `**** **** **** ${value.slice(-4)}`;
}

export function maskPhone(value: string): string {
  if (!value) return '';
  if (value.length < 7) return '****';
  return `${value.slice(0, 3)}****${value.slice(-4)}`;
}

/** 身份证 18 位校验码（GB 11643-1999）；只校验格式与校验位，不查库。 */
export function isValidIdNumber(value: string): boolean {
  const id = value.trim().toUpperCase();
  if (!/^\d{17}[\dX]$/.test(id)) return false;
  const birth = id.slice(6, 14);
  const year = Number(birth.slice(0, 4));
  const month = Number(birth.slice(4, 6));
  const day = Number(birth.slice(6, 8));
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    year < 1900 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return false;
  }
  const weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
  const checks = ['1', '0', 'X', '9', '8', '7', '6', '5', '4', '3', '2'];
  const sum = id
    .slice(0, 17)
    .split('')
    .reduce((total, char, index) => total + Number(char) * weights[index], 0);
  return checks[sum % 11] === id[17];
}

/** 通过身份证反推生日（YYYY-MM-DD）；格式不合法返回 null，交给调用方报错。 */
export function birthdayFromIdNumber(value: string): string | null {
  const id = value.trim().toUpperCase();
  if (!isValidIdNumber(id)) return null;
  const birth = id.slice(6, 14);
  return `${birth.slice(0, 4)}-${birth.slice(4, 6)}-${birth.slice(6, 8)}`;
}