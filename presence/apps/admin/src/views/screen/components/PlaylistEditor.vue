<template>
  <div>
    <div class="toolbar">
      <a-select v-model:value="screenId" style="width: 220px" @change="load">
        <a-select-option v-for="s in screens" :key="s.id" :value="s.id">{{ s.name }}</a-select-option>
      </a-select>
      <a-button type="primary" :disabled="!dirty" :loading="saving" @click="save">保存列表</a-button>
      <span class="hint">按顺序播放；停用的项播放端会跳过</span>
    </div>

    <a-spin :spinning="loading">
      <a-empty v-if="!items.length" description="列表为空，点下方「添加素材」" />
      <div v-for="(row, index) in items" :key="row.mediaId" class="row">
        <span class="order">{{ index + 1 }}</span>
        <div class="thumb">
          <img v-if="row.media.type === 'IMAGE'" :src="row.media.url" />
          <video v-else :src="row.media.url" preload="metadata" muted playsinline />
        </div>
        <div class="info">
          <div class="title">{{ row.media.name }}</div>
          <a-tag :color="row.media.type === 'IMAGE' ? 'blue' : 'purple'">{{ row.media.type === 'IMAGE' ? '图片' : '视频' }}</a-tag>
        </div>
        <a-switch :checked="row.isActive" checked-children="启用" un-checked-children="停用" @change="(v: boolean) => { row.isActive = v; dirty = true }" />
        <a-space>
          <a-button size="small" :disabled="index === 0" @click="move(index, -1)">上移</a-button>
          <a-button size="small" :disabled="index === items.length - 1" @click="move(index, 1)">下移</a-button>
          <a-button size="small" danger @click="remove(index)">移除</a-button>
        </a-space>
      </div>
    </a-spin>

    <a-button style="margin-top: 16px" @click="showAdd = true">+ 添加素材</a-button>

    <a-modal v-model:open="showAdd" title="添加素材" :footer="null" width="640">
      <a-empty v-if="!available.length" description="素材库没有可添加的素材，先去「素材库」上传" />
      <div class="add-grid">
        <a-card v-for="m in available" :key="m.id" size="small" hoverable class="add-cell" @click="add(m)">
          <div class="thumb">
            <img v-if="m.type === 'IMAGE'" :src="m.url" />
            <video v-else :src="m.url" preload="metadata" muted playsinline />
          </div>
          <div class="title">{{ m.name }}</div>
        </a-card>
      </div>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { message } from 'ant-design-vue'
import {
  listScreenItems,
  listScreenMedia,
  saveScreenItems,
  type ScreenInfo,
  type ScreenItemRow,
  type ScreenMediaItem,
} from '@/api/screen'

const props = defineProps<{ screens: ScreenInfo[] }>()
const screenId = ref(props.screens[0]?.id || '')
const items = ref<{ mediaId: string; isActive: boolean; media: { id: string; name: string; type: 'IMAGE' | 'VIDEO'; url: string } }[]>([])
const mediaLibrary = ref<ScreenMediaItem[]>([])
const loading = ref(false)
const saving = ref(false)
const dirty = ref(false)
const showAdd = ref(false)

const available = computed(() => {
  const used = new Set(items.value.map((i) => i.mediaId))
  return mediaLibrary.value.filter((m) => !used.has(m.id))
})

async function load() {
  if (!screenId.value) return
  loading.value = true
  try {
    const [rows, medias] = await Promise.all([listScreenItems(screenId.value), listScreenMedia()])
    items.value = rows.map((r: ScreenItemRow) => ({
      mediaId: r.mediaId,
      isActive: r.isActive,
      media: { id: r.media.id, name: r.media.name, type: r.media.type, url: r.media.url },
    }))
    mediaLibrary.value = medias
    dirty.value = false
  } finally {
    loading.value = false
  }
}

function add(m: ScreenMediaItem) {
  items.value.push({ mediaId: m.id, isActive: true, media: { id: m.id, name: m.name, type: m.type, url: m.url } })
  dirty.value = true
}

function move(index: number, delta: number) {
  const target = index + delta
  if (target < 0 || target >= items.value.length) return
  const list = [...items.value]
  ;[list[index], list[target]] = [list[target], list[index]]
  items.value = list
  dirty.value = true
}

function remove(index: number) {
  items.value.splice(index, 1)
  dirty.value = true
}

async function save() {
  saving.value = true
  try {
    await saveScreenItems(screenId.value, items.value.map((i) => ({ mediaId: i.mediaId, isActive: i.isActive })))
    await load()
    message.success('已保存，播放端下一轮生效')
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  if (!props.screens.length) return
  await load()
})
defineExpose({ load })
</script>

<style scoped>
.toolbar { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
.hint { color: #999; font-size: 12px; }
.row { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-bottom: 1px solid #f0f0f0; }
.order { width: 24px; color: #999; text-align: right; }
.thumb { width: 96px; height: 56px; background: #111; display: flex; align-items: center; justify-content: center; overflow: hidden; flex: none; }
.thumb img, .thumb video { max-width: 100%; max-height: 100%; }
.info { flex: 1; display: flex; align-items: center; gap: 8px; }
.title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 320px; }
.add-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 12px; }
.add-cell { cursor: pointer; }
</style>