<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { message } from 'ant-design-vue'
import { api } from '../shell/api'
import { useSession } from '../shell/session'
import { businessDate } from '../../core/time'
interface RecordItem { id: string; title: string; amountYuan: string; status: string; businessDate: string; workflowVersion: number }
const session = useSession()
const rows = ref<RecordItem[]>([])
const flows = ref<{ id: string; name: string }[]>([])
const loading = ref(false)
const busy = ref(false)
const open = ref(false)
const error = ref('')
const formError = ref('')
const offset = ref(0)
const form = reactive({ title: '', amountYuan: '', businessDate: '', workflowId: '', idempotencyKey: '' })
const labels: Record<string, string> = { PENDING: '审批中', APPROVED: '已通过', REJECTED: '已驳回' }
const columns = [{ title: '申请标题', dataIndex: 'title' }, { title: '金额（元）', dataIndex: 'amountYuan' }, { title: '业务日期', dataIndex: 'businessDate' }, { title: '流程版本', dataIndex: 'workflowVersion' }, { title: '状态', key: 'status' }]
async function load() {
  loading.value = true; error.value = ''
  try { [rows.value, flows.value] = await Promise.all([api<RecordItem[]>('/requests?offset=' + offset.value), api<typeof flows.value>('/workflows')]) }
  catch (cause) { error.value = (cause as Error).message }
  finally { loading.value = false }
}
function create() {
  Object.assign(form, { title: '', amountYuan: '', businessDate: businessDate(new Date().toISOString(), 'Asia/Shanghai'), workflowId: flows.value[0]?.id ?? '', idempotencyKey: crypto.randomUUID() })
  formError.value = ''; open.value = true
}
async function submit() {
  if (busy.value) return
  busy.value = true; formError.value = ''
  try { await api('/requests', form); open.value = false; message.success('申请已提交，审批任务已进入统一待办'); offset.value = 0; await load() }
  catch (cause) { formError.value = (cause as Error).message }
  finally { busy.value = false }
}
async function turn(delta: number) { offset.value += delta; await load() }
onMounted(load)
</script>

<template>
  <section class="page">
    <div class="page-head"><div><h1>申请记录</h1><p class="subtitle">提交一次，按流程流转；金额输入为元，存储为整数分。</p></div><a-button v-if="session.can('demo:request:create')" type="primary" :disabled="loading" @click="create">新建申请</a-button></div>
    <a-alert v-if="error" type="error" :message="error" show-icon />
    <div class="panel">
      <div class="toolbar"><span class="eyebrow">当前组织 · 第 {{ offset / 50 + 1 }} 页</span><a-button :loading="loading" @click="load">刷新</a-button></div>
      <a-table :columns="columns" :data-source="rows" row-key="id" :pagination="false" :loading="loading" :scroll="{ x: 720 }">
        <template #bodyCell="{ column, record }"><a-tag v-if="column.key === 'status'" :color="record.status === 'APPROVED' ? 'green' : record.status === 'REJECTED' ? 'red' : 'gold'">{{ labels[record.status] }}</a-tag></template>
        <template #emptyText><a-empty description="还没有申请记录" /></template>
      </a-table>
      <a-space class="feedback"><a-button :disabled="offset === 0 || loading" @click="turn(-50)">上一页</a-button><a-button :disabled="rows.length < 50 || loading" @click="turn(50)">下一页</a-button></a-space>
    </div>
    <a-modal v-model:open="open" title="新建申请" :footer="null" :mask-closable="!busy" :closable="!busy" :keyboard="!busy">
      <a-alert v-if="formError" type="error" :message="formError" />
      <a-form :model="form" layout="vertical" @finish="submit">
        <a-form-item label="申请标题" name="title" :rules="[{ required: true, whitespace: true, max: 100 }]"><a-input v-model:value="form.title" :maxlength="100" /></a-form-item>
        <a-form-item label="金额（元）" name="amountYuan" :rules="[{ required: true, pattern: /^(0|[1-9]\d*)(\.\d{1,2})?$/, message: '请输入最多两位小数的非负金额' }]"><a-input v-model:value="form.amountYuan" inputmode="decimal" placeholder="例如 299.00" /></a-form-item>
        <a-form-item label="业务日期（上海时区）" name="businessDate" :rules="[{ required: true }]"><a-input v-model:value="form.businessDate" type="date" /></a-form-item>
        <a-form-item label="审批流程" name="workflowId" :rules="[{ required: true, message: '请先配置可用流程' }]"><a-select v-model:value="form.workflowId" :options="flows.map(flow => ({ value: flow.id, label: flow.name }))" /></a-form-item>
        <a-space><a-button :disabled="busy" @click="open = false">取消</a-button><a-button type="primary" html-type="submit" :loading="busy">提交申请</a-button></a-space>
      </a-form>
    </a-modal>
  </section>
</template>
