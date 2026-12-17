import { TrainerPortalService } from '../src/modules/trainer-portal/trainer-portal.service'
import { TrainerPortalAdminService } from '../src/modules/trainer-portal/trainer-portal-admin.service'
import { BusinessException } from '../src/common/exceptions/business.exception'

/**
 * 入驻申请拆分「花名（对外展示）/ 结算信息」后的服务端口径：
 * - 新表单必须带 settlement，缺字段按业务提示拒绝；
 * - 旧客户端只有 realName、没有 settlement，返回升级提示而不是照常入档；
 * - 审核通过用花名建档案（displayName 唯一），结算信息落到 settle_* 列；
 * - 历史申请（只有 realName）按花名兜底，settle_* 保持为空。
 */
describe('入驻申请：花名与结算信息', () => {
  const settleInput = {
    realName: '陈某某',
    idType: 'ID_CARD',
    idNo: '31010119900101 123x',
    bankName: '招商银行上海分行',
    accountName: '陈某某',
    accountNo: '6225 8888 8888 1234',
  }

  function makePortalService() {
    const prisma: any = {
      user: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'user-new' }),
      },
      trainerProposal: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({ id: 'app-1', status: 'PENDING', createdAt: new Date(), ...data }),
        ),
      },
      $transaction: jest.fn(async (fn: any) => fn(prisma)),
    }
    const service = new (TrainerPortalService as any)(prisma, {}, {}, {}, {})
    return { service: service as TrainerPortalService, prisma }
  }

  function makeAdminService() {
    const prisma: any = {
      trainerProposal: {
        findUnique: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
      },
      trainerProfile: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'tp-1', ...data })),
      },
      trainerLevel: { findUnique: jest.fn().mockResolvedValue({ level: 1, hourlyRate: 180 }) },
      user: { update: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn(async (fn: any) => fn(prisma)),
    }
    const passwordPolicy: any = { assertValid: jest.fn() }
    const service = new TrainerPortalAdminService(prisma, passwordPolicy)
    return { service, prisma }
  }

  function pendingRow(form: any) {
    return {
      id: 'app-1',
      status: 'PENDING',
      userId: 'u-1',
      form,
      trainerId: null,
      createdAt: new Date('2026-12-17T02:00:00Z'),
      user: { id: 'u-1', phone: '13800000000', isTrainer: false, trainerProfile: null },
    }
  }

  const admin = { adminId: 'admin-1', username: '教务小张' } as any

  describe('submitApplication', () => {
    it('缺少结算信息时拒绝并说明原因', async () => {
      const { service, prisma } = makePortalService()
      const err = await service
        .submitApplication({ displayName: '阿九', phone: '13800000000' } as any)
        .catch((e) => e)
      expect(err).toBeInstanceOf(BusinessException)
      expect(err.message).toContain('结算信息')
      expect(prisma.$transaction).not.toHaveBeenCalled()
    })

    it('旧客户端（只有 realName）返回升级提示', async () => {
      const { service } = makePortalService()
      const err = await service
        .submitApplication({ realName: '陈某某', phone: '13800000000' } as any)
        .catch((e) => e)
      expect(err).toBeInstanceOf(BusinessException)
      expect(err.message).toContain('更新小程序')
    })

    it('证件号格式不符合所选类型时拒绝', async () => {
      const { service, prisma } = makePortalService()
      const err = await service
        .submitApplication({
          displayName: '阿九',
          phone: '13800000000',
          settlement: { ...settleInput, idNo: '123' },
        } as any)
        .catch((e) => e)
      expect(err).toBeInstanceOf(BusinessException)
      expect(err.message).toBe('证件号格式不正确')
      expect(prisma.trainerProposal.create).not.toHaveBeenCalled()
    })

    it('提交成功：存花名与规范化结算信息，用户昵称取花名', async () => {
      const { service, prisma } = makePortalService()
      const res = await service.submitApplication({
        displayName: '阿九',
        phone: '13800000000',
        city: '上海',
        specialties: ['阴瑜伽'],
        settlement: settleInput,
      } as any)

      expect(res.applicationId).toBe('app-1')
      expect(prisma.user.create).toHaveBeenCalledWith({
        data: { phone: '13800000000', nickname: '阿九' },
        select: { id: true },
      })
      const savedForm = prisma.trainerProposal.create.mock.calls[0][0].data.form
      expect(savedForm.displayName).toBe('阿九')
      expect(savedForm.realName).toBeUndefined()
      expect(savedForm.settlement).toEqual({
        realName: '陈某某',
        idType: 'ID_CARD',
        idNo: '31010119900101123X',
        bankName: '招商银行上海分行',
        accountName: '陈某某',
        accountNo: '6225888888881234',
      })
    })
  })

  describe('approveApplication', () => {
    it('用花名建档案并写入 settle_* 列', async () => {
      const { service, prisma } = makeAdminService()
      prisma.trainerProposal.findUnique.mockResolvedValue(
        pendingRow({
          displayName: '阿九',
          phone: '13800000000',
          city: '上海',
          specialties: [],
          settlement: { ...settleInput, idNo: '31010119900101123X', accountNo: '6225888888881234' },
        }),
      )

      const res = await service.approveApplication(admin, 'app-1', {
        level: 1,
        initialPassword: 'Abc12345',
      })

      expect(res.trainerId).toBe('tp-1')
      expect(res.phone).toBe('13800000000')
      const data = prisma.trainerProfile.create.mock.calls[0][0].data
      expect(data.displayName).toBe('阿九')
      expect(data.settleRealName).toBe('陈某某')
      expect(data.settleIdType).toBe('ID_CARD')
      expect(data.settleIdNo).toBe('31010119900101123X')
      expect(data.settleBankName).toBe('招商银行上海分行')
      expect(data.settleAccountName).toBe('陈某某')
      expect(data.settleAccountNo).toBe('6225888888881234')
    })

    it('历史申请只有 realName 时按花名兜底，settle_* 为空', async () => {
      const { service, prisma } = makeAdminService()
      prisma.trainerProposal.findUnique.mockResolvedValue(
        pendingRow({ realName: '陈某某', phone: '13800000000', specialties: [] }),
      )

      await service.approveApplication(admin, 'app-1', { level: 1, initialPassword: 'Abc12345' })

      const data = prisma.trainerProfile.create.mock.calls[0][0].data
      expect(data.displayName).toBe('陈某某')
      expect(data.settleRealName).toBeNull()
      expect(data.settleIdNo).toBeNull()
    })

    it('重名花名拒绝建档', async () => {
      const { service, prisma } = makeAdminService()
      prisma.trainerProposal.findUnique.mockResolvedValue(
        pendingRow({ displayName: '阿九', phone: '13800000000', specialties: [] }),
      )
      prisma.trainerProfile.findUnique.mockResolvedValue({ id: 'tp-exist' })

      const err = await service
        .approveApplication(admin, 'app-1', { level: 1, initialPassword: 'Abc12345' })
        .catch((e) => e)
      expect(err).toBeInstanceOf(BusinessException)
      expect(err.message).toContain('同名导师')
      expect(prisma.trainerProfile.create).not.toHaveBeenCalled()
    })
  })

  describe('applicationDetail', () => {
    it('对外资料首项为花名，结算信息带证件类型文案', async () => {
      const { service, prisma } = makeAdminService()
      prisma.trainerProposal.findUnique.mockResolvedValue(
        pendingRow({
          displayName: '阿九',
          phone: '13800000000',
          specialties: ['阴瑜伽'],
          settlement: { ...settleInput, idNo: '31010119900101123X', accountNo: '6225888888881234' },
        }),
      )

      const detail = await service.applicationDetail('app-1')

      expect(detail.displayName).toBe('阿九')
      expect(detail.realName).toBe('陈某某')
      const first = detail.fields[0]
      expect(first.key).toBe('displayName')
      expect(first.label).toContain('花名')
      expect(first.value).toBe('阿九')
      expect(detail.settlement).toEqual(
        expect.objectContaining({ idTypeLabel: '身份证', accountNo: '6225888888881234' }),
      )
    })

    it('历史申请：花名回退 realName，settlement 为 null', async () => {
      const { service, prisma } = makeAdminService()
      prisma.trainerProposal.findUnique.mockResolvedValue(
        pendingRow({ realName: '陈某某', phone: '13800000000', specialties: [] }),
      )

      const detail = await service.applicationDetail('app-1')

      expect(detail.displayName).toBe('陈某某')
      expect(detail.fields[0].value).toBe('陈某某')
      expect(detail.settlement).toBeNull()
    })
  })
})
