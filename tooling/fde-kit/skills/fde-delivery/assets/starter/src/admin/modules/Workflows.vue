<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { message } from 'ant-design-vue'
import { api } from '../shell/api'
interface Flow { id: string; name: string; version: number; steps: string[] }
interface User { id: string; name: string; disabled: boolean; roleId: string }
const flows = ref<Flow[]>([])
const people = ref<User[]>([])
const loading = ref(false)
const busy = ref(false)
const open = ref(false)
const error = ref('')
const formError = ref('')
const form = reactive({ id: '', name: '', version: 1, steps: [''] })
const columns = [{ title: '流程名称', dataIndex: 'name' }, { title: '当前版本', dataIndex: 'version' }, { title: '审批节点', key: 'steps' }, { title: '操作', key: 'action' }]
async function load() {
  loading.value = true; error.value = ''
  try {
    const [items, iam] = await Promise.all([api<Flow[]>('/workflows'), api<{ users: User[]; roles: { id: string; permissions: string[] }[] }>('/iam')])
    flows.value = items
    people.value = iam.users.filter(user => !user.disabled && iam.roles.some(role => role.id === user.roleId && role.permissions.includes('workflow:task:approve')))
  } catch (cause) { error.value = (cause as Error).message }
  finally { loading.value = false }
}
function edit(flow?: Flow) { Object.assign(form, flow ? { ...flow, steps: [...flow.steps] } : { id: '', name: '', version: 1, steps: [''] }); formError.value = ''; open.value = true }
function moveUp(index: number) { [form.steps[index - 1], form.steps[index]] = [form.steps[index], form.steps[index - 1]] }
async function save() {
  if (busy.value) return
  if (form.steps.some(step => !step)) { formError.value = '每个节点都需要指定审批人'; return }
  busy.value = true; formError.value = ''
  try {
    const body = { name: form.name, steps: form.steps }
    await api('/workflows' + (form.id ? '/' + form.id : ''), form.id ? { ...body, version: form.version } : body, form.id ? 'PUT' : 'POST')
    open.value = false; message.success('新版本已保存，进行中的申请保持原流程'); await load()
  } catch (cause) { formError.value = (cause as Error).message }
  finally { busy.value = false }
}
onMounted(load)
</script>

<template>
  <section class="page">
    <div class="page-head"><div><h1>流程配置</h1><p class="subtitle">顺序审批，逐级流转。修改仅影响新申请，历史申请保留提交时快照。</p></div><a-button type="primary" @click="edit()">新建流程</a-button></div>
    <a-alert v-if="error" type="error" :message="error" />
    <div class="panel"><div class="toolbar"><span class="eyebrow">版本化工作流</span><a-button :loading="loading" @click="load">刷新</a-button></div>
      <a-table :columns="columns" :data-source="flows" row-key="id" :pagination="false" :loading="loading" :scroll="{ x: 600 }">
        <template #bodyCell="{ column, record }"><span v-if="column.key === 'steps'">{{ record.steps.length }} 个顺序节点</span><a-button v-else-if="column.key === 'action'" type="link" @click="edit(record)">编辑新版本</a-button></template>
      </a-table>
    </div>
    <a-modal v-model:open="open" :title="form.id ? '编辑流程 · 发布新版本' : '新建流程'" :footer="null" :mask-closable="!busy" :closable="!busy">
      <a-alert v-if="formError" type="error" :message="formError" />
      <a-form :model="form" layout="vertical" @finish="save">
        <a-form-item label="流程名称" name="name" :rules="[{ required: true, whitespace: true, max: 80 }]"><a-input v-model:value="form.name" /></a-form-item>
        <p>审批顺序（最多10步）</p>
        <div v-for="(_, index) in form.steps" :key="index" class="step-line">
          <span>{{ index + 1 }}</span><a-select v-model:value="form.steps[index]" :aria-label="`第${index + 1}步审批人`" placeholder="选择审批人" :options="people.map(person => ({ value: person.id, label: person.name }))" />
          <a-button :disabled="index === 0" @click="moveUp(index)">上移</a-button><a-button :disabled="form.steps.length === 1" @click="form.steps.splice(index, 1)">移除</a-button>
        </div>
        <a-button :disabled="form.steps.length >= 10" @click="form.steps.push('')">添加节点</a-button>
        <div class="feedback"><a-space><a-button :disabled="busy" @click="open = false">取消</a-button><a-button type="primary" html-type="submit" :loading="busy">保存流程</a-button></a-space></div>
      </a-form>
    </a-modal>
  </section>
</template>
