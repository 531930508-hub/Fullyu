import { Injectable } from '@nestjs/common'
import { PrismaService } from '../../../common/prisma.service'

export type StoreAliasStatus = 'RESOLVED' | 'UNRESOLVED' | 'MISSING'

export interface StoreAliasResolution {
  entityCode: string | null
  storeName: string | null
  status: StoreAliasStatus
}

@Injectable()
export class StoreAliasService {
  constructor(private readonly prisma: PrismaService) {}

  normalize(value: string): string {
    return value.trim().replace(/[\s\-_（）()]/g, '').toLowerCase()
  }

  async resolve(rawStoreName?: string | null, entityCode?: string | null): Promise<StoreAliasResolution> {
    const text = (rawStoreName || '').trim()
    if (!text) return { entityCode: null, storeName: null, status: 'MISSING' }

    const alias = await this.prisma.fgStoreAlias.findUnique({
      where: { normalizedAlias: this.normalize(text) },
    })
    if (alias && alias.active) {
      return { entityCode: alias.entityCode, storeName: alias.storeName, status: 'RESOLVED' }
    }

    const store = entityCode
      ? await this.prisma.fgStore.findUnique({
          where: { entityCode_name: { entityCode, name: text } },
        })
      : await this.prisma.fgStore.findFirst({ where: { name: text } })
    if (store) {
      return { entityCode: store.entityCode, storeName: store.name, status: 'RESOLVED' }
    }

    return { entityCode: null, storeName: text, status: 'UNRESOLVED' }
  }
}