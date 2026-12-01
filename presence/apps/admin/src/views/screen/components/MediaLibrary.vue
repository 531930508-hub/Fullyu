<template>
  <div>
    <div class="toolbar">
      <a-button type="primary" :loading="uploading" @click="pickFile">上传图片 / 视频</a-button>
      <span v-if="uploading" class="progress">上传中 {{ progress }}%</span>
      <span class="hint">图片 JPG/PNG/WebP ≤20MB；视频 MP4 ≤500MB；建议按屏幕比例制作</span>
      <input ref="fileInput" type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm" style="display: none" @change="onFileChange" />
    </div>
    <a-spin :spinning="loading">
      <div class="grid">
        <a-card v-for="item in medias" :key="item.id" size="small" class="cell">
          <template #title>
            <span class="name" :title="item.name">{{ item.name }}</span>
          </template>
          <div class="preview">
            <img v-if="item.type === 'IMAGE'" :src="item.url" />
            <video v-else :src="item.url" preload="metadata" muted playsinline />
          </div>
          <div class="foot">
            <a-tag :color="item.type === 'IMAGE' ? 'blue' : 'purple'">{{ item.type === 'IMAGE' ? '图片' : '视频' }}</a-tag>
            <span class="size">{{ sizeText(item.sizeBytes) }}</span>
            <a-popconfirm title="删除素材会同时从各屏播放列表移除，确定？" @confirm="remove(item)">
              <a style="color: #c0392b">删除</a>
            </a-popconfirm>
          </div>
        </a-card>
      </div>
      <a-empty v-if="!loading && !medias.length" description="还没有素材，先上传一张图片试试" />
    </a-spin>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { message } from 'ant-design-vue'
import { createScreenMedia, deleteScreenMedia, listScreenMedia, type ScreenMediaItem } from '@/api/screen'
import { getUploadPolicy, uploadToOss } from '@/api/upload'

const emit = defineEmits<{ (e: 'change'): void }>()
const medias = ref<ScreenMediaItem[]>([])
const loading = ref(false)
const uploading = ref(false)
const progress = ref(0)
const fileInput = ref<HTMLInputElement | null>(null)

function sizeText(bytes: number | null) {
  if (!bytes) return '-'
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)}MB` : `${Math.round(bytes / 1024)}KB`
}

async function load() {
  loading.value = true
  try {
    medias.value = await listScreenMedia()
  } finally {
    loading.value = false
  }
}

function pickFile() {
  fileInput.value?.click()
}

function classify(name: string): { type: 'IMAGE' | 'VIDEO'; maxSizeMB: number } | null {
  const ext = name.split('.').pop()?.toLowerCase() || ''
  if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) return { type: 'IMAGE', maxSizeMB: 20 }
  if (['mp4', 'mov', 'webm'].includes(ext)) return { type: 'VIDEO', maxSizeMB: 500 }
  return null
}

async function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const rule = classify(file.name)
  if (!rule) { message.error('仅支持 JPG/PNG/WebP/GIF 图片或 MP4/MOV/WebM 视频'); return }
  if (file.size > rule.maxSizeMB * 1024 * 1024) { message.error(`文件超过 ${rule.maxSizeMB}MB 上限`); return }
  uploading.value = true
  progress.value = 0
  try {
    const policy = await getUploadPolicy('screen', file.name, rule.maxSizeMB)
    await uploadToOss(policy, file, (p) => { progress.value = p })
    await createScreenMedia({ key: policy.key, name: file.name, type: rule.type, mimeType: file.type, sizeBytes: file.size })
    message.success('上传成功')
    await load()
    emit('change')
  } catch (err: any) {
    message.error(err?.message || '上传失败')
  } finally {
    uploading.value = false
  }
}

async function remove(item: ScreenMediaItem) {
  try {
    await deleteScreenMedia(item.id)
    message.success('已删除')
    await load()
    emit('change')
  } catch { /* 全局拦截器已提示 */ }
}

onMounted(load)
defineExpose({ load })
</script>

<style scoped>
.toolbar { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; flex-wrap: wrap; }
.progress { color: #6b463c; }
.hint { color: #999; font-size: 12px; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 16px; }
.preview { height: 140px; background: #111; display: flex; align-items: center; justify-content: center; overflow: hidden; }
.preview img, .preview video { max-width: 100%; max-height: 140px; }
.name { display: inline-block; max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.foot { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
.size { color: #999; font-size: 12px; flex: 1; }
</style>