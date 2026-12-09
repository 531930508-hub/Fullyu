import { Test } from '@nestjs/testing'
import { INestApplication } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { PrismaService } from '../src/common/prisma.service'
import { VenueService } from '../src/modules/venue/venue.service'
import { CourseService } from '../src/modules/course/course.service'
import { SettlementService } from '../src/modules/settlement/settlement.service'
import { TeacherFeesService } from '../src/modules/settlement/teacher-fees.service'
import { NotificationService } from '../src/common/notification/notification.service'
import { StorageService } from '../src/common/storage/storage.service'
import { Seeder, createNotificationMock } from './helpers'

/**
 * 场地删除规则（真实 MySQL）：
 * - 有课程占用 → 业务拦截
 * - 有预约记录（无课程，如纯租赁/内部预约）→ 业务拦截，不得抛 Prisma 外键错误
 * - 无关联数据 → 可删除
 */
describe('场地删除', () => {
  let app: INestApplication
  let prisma: PrismaService
  let venueSvc: VenueService
  let seeder: Seeder

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        PrismaService,
        VenueService,
        CourseService,
        SettlementService,
        TeacherFeesService,
        StorageService,
        ConfigService,
        { provide: NotificationService, useValue: createNotificationMock() },
      ],
    }).compile()
    app = moduleRef.createNestApplication()
    await app.init()
    prisma = moduleRef.get(PrismaService)
    venueSvc = moduleRef.get(VenueService)
    seeder = new Seeder(prisma)
  })

  afterAll(async () => {
    await seeder.cleanup()
    await app.close()
  })

  it('A. 存在预约记录时拦截删除（不再抛 venue_id 外键错误）', async () => {
    const venue = await seeder.venue()
    await seeder.reservation({ venueId: venue.id })

    await expect(venueSvc.remove(venue.id)).rejects.toThrow(/预约记录/)

    expect(await prisma.venue.findUnique({ where: { id: venue.id } })).toBeTruthy()
    expect(await prisma.venueReservation.count({ where: { venueId: venue.id } })).toBe(1)
  })

  it('B. 被课程占用时仍按课程拦截', async () => {
    const venue = await seeder.venue()
    await seeder.course({ status: 'DRAFT', venueId: venue.id })

    await expect(venueSvc.remove(venue.id)).rejects.toThrow(/课程占用/)
    expect(await prisma.venue.findUnique({ where: { id: venue.id } })).toBeTruthy()
  })

  it('C. 无关联课程与预约时可正常删除', async () => {
    const venue = await seeder.venue()

    await expect(venueSvc.remove(venue.id)).resolves.toEqual({ success: true })
    expect(await prisma.venue.findUnique({ where: { id: venue.id } })).toBeNull()
  })
})