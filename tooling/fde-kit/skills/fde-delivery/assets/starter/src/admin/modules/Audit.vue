<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { api } from '../shell/api'
interface Entry { id: string; action: string; resourceId: string; createdAt: string; actor: { name: string } }
const entries = ref<Entry[]>([])
const loading = ref(false)
const error = ref('')
const columns = [{ title: '操作时间（上海）', key: 'time' }, { title: '操作人', key: 'actor' }, { title: '操作类型', dataIndex: 'action' }, { title: '对象编号', dataIndex: 'resourceId' }]
const format = (value: string) => new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'medium', hour12: false }).format(new Date(value))
async function load() {
  loading.value = true; error.value = ''
  try { entries.value = await api<Entry[]>('/audit') }
  catch (cause) { error.value = (cause as Error).message }
  finally { loading.value = false }
}
onMounted(load)
</script>
<template>
  <section class="page">
    <div class="page-head"><div><h1>操作审计</h1><p class="subtitle">最近100条操作 · 仅当前组织 · 不记录密码、会话凭据或申请正文。</p></div><a-button :loading="loading" @click="load">刷新审计</a-button></div>
    <a-alert v-if="error" type="error" :message="error" />
    <div class="panel"><a-table :columns="columns" :data-source="entries" row-key="id" :loading="loading" :scroll="{ x: 850 }"><template #bodyCell="{ column, record }"><span v-if="column.key === 'time'">{{ format(record.createdAt) }}</span><span v-else-if="column.key === 'actor'">{{ record.actor.name }}</span></template></a-table></div>
  </section>
</template>
