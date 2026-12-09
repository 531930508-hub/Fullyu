<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { message } from 'ant-design-vue'
import { api } from '../shell/api'
import { useSession } from '../shell/session'
interface Task { id: string; source: string; step: number; request: { title: string; amountYuan: string; workflowVersion: number; businessDate: string } }
const session = useSession()
const tasks = ref<Task[]>([])
const selected = ref<Task | null>(null)
const open = ref(false)
const loading = ref(false)
const busy = ref(false)
const error = ref('')
const decisionError = ref('')
const offset = ref(0)
const columns = [{ title: '待办事项', key: 'title' }, { title: '来源', key: 'source' }, { title: '金额（元）', key: 'amount' }, { title: '当前节点', key: 'step' }, { title: '操作', key: 'action' }]
async function load() {
  loading.value = true; error.value = ''
  try { tasks.value = await api<Task[]>('/inbox?offset=' + offset.value) }
  catch (cause) { error.value = (cause as Error).message }
  finally { loading.value = false }
}
function view(task: Task) { selected.value = task; decisionError.value = ''; open.value = true }
async function decide(decision: 'APPROVE' | 'REJECT') {
  if (busy.value || !selected.value) return
  busy.value = true; decisionError.value = ''
  try { await api('/tasks/' + selected.value.id + '/decision', { decision }); open.value = false; message.success('处理结果已保存'); await load() }
  catch (cause) { decisionError.value = (cause as Error).message }
  finally { busy.value = false }
}
async function turn(delta: number) { offset.value += delta; await load() }
onMounted(load)
</script>

<template>
  <section class="page">
    <div class="page-head"><div><h1>统一待办</h1><p class="subtitle">需要你处理的事项，都在这里。业务模块提供来源，不各建一套审批入口。</p></div><a-button :loading="loading" @click="load">刷新待办</a-button></div>
    <a-alert v-if="error" type="error" :message="error" />
    <div class="panel">
      <div class="toolbar"><strong>待我处理</strong><a-tag>{{ tasks.length === 50 ? '50+' : tasks.length }} 项</a-tag></div>
      <a-table :data-source="tasks" :columns="columns" row-key="id" :loading="loading" :pagination="false" :scroll="{ x: 700 }">
        <template #bodyCell="{ column, record }">
          <span v-if="column.key === 'title'">{{ record.request.title }}</span>
          <a-tag v-else-if="column.key === 'source'">申请审批</a-tag>
          <span v-else-if="column.key === 'amount'" class="amount">{{ record.request.amountYuan }}</span>
          <span v-else-if="column.key === 'step'">第 {{ record.step + 1 }} 步</span>
          <a-button v-else-if="column.key === 'action'" type="link" @click="view(record)">查看并处理</a-button>
        </template>
        <template #emptyText><a-empty description="当前没有待处理事项" /></template>
      </a-table>
      <a-space class="feedback"><a-button :disabled="offset === 0 || loading" @click="turn(-50)">上一页</a-button><a-button :disabled="tasks.length < 50 || loading" @click="turn(50)">下一页</a-button></a-space>
    </div>
    <a-modal v-model:open="open" title="处理待办" :footer="null" :mask-closable="!busy" :closable="!busy" :keyboard="!busy">
      <template v-if="selected">
        <a-alert v-if="decisionError" type="error" :message="decisionError" />
        <a-descriptions :column="1" bordered>
          <a-descriptions-item label="申请标题">{{ selected.request.title }}</a-descriptions-item>
          <a-descriptions-item label="申请金额">¥ {{ selected.request.amountYuan }}</a-descriptions-item>
          <a-descriptions-item label="业务日期">{{ selected.request.businessDate }}</a-descriptions-item>
          <a-descriptions-item label="提交时流程版本">v{{ selected.request.workflowVersion }}</a-descriptions-item>
        </a-descriptions>
        <a-space class="feedback" wrap><a-button :disabled="busy" @click="open = false">取消</a-button><template v-if="session.can('workflow:task:approve')"><a-button danger :disabled="busy" @click="decide('REJECT')">驳回申请</a-button><a-button type="primary" :loading="busy" @click="decide('APPROVE')">通过申请</a-button></template></a-space>
      </template>
    </a-modal>
  </section>
</template>
