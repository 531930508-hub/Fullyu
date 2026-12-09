<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { message } from 'ant-design-vue'
import { api } from '../shell/api'
import { useSession } from '../shell/session'
interface User { id: string; name: string; login: string; roleId: string; disabled: boolean }
interface Role { id: string; name: string; permissions: string[] }
const session = useSession()
const data = ref<{ users: User[]; roles: Role[]; organization: { name: string }; permissions: string[] }>({ users: [], roles: [], organization: { name: '' }, permissions: [] })
const loading = ref(false)
const busy = ref(false)
const error = ref('')
const formError = ref('')
const open = ref(false)
const mode = ref<'user' | 'role' | 'access'>('user')
const form = reactive({ id: '', name: '', login: '', password: '', roleId: '', disabled: false, permissions: [] as string[] })
const columns = [{ title: '姓名', dataIndex: 'name' }, { title: '账号', dataIndex: 'login' }, { title: '角色', key: 'role' }, { title: '状态', key: 'status' }, { title: '操作', key: 'action' }]
async function load() {
  loading.value = true; error.value = ''
  try { data.value = await api('/iam') }
  catch (cause) { error.value = (cause as Error).message }
  finally { loading.value = false }
}
function create(kind: typeof mode.value, user?: User) {
  mode.value = kind; formError.value = ''
  Object.assign(form, { id: '', name: '', login: '', password: '', roleId: data.value.roles[0]?.id ?? '', disabled: false, permissions: [] }, user ?? {})
  open.value = true
}
async function save() {
  if (busy.value) return
  busy.value = true; formError.value = ''
  try {
    if (mode.value === 'role') await api('/iam/roles', { name: form.name, permissions: form.permissions })
    else if (mode.value === 'access') await api('/iam/users/' + form.id, { roleId: form.roleId, disabled: form.disabled }, 'PUT')
    else await api('/iam/users', { login: form.login, name: form.name, roleId: form.roleId, password: form.password })
    form.password = ''; open.value = false; message.success('已保存，权限变更会撤销该账号旧会话'); await load()
  } catch (cause) { formError.value = (cause as Error).message }
  finally { busy.value = false }
}
onMounted(load)
</script>

<template>
  <section class="page">
    <div class="page-head"><div><h1>组织与权限</h1><p class="subtitle">{{ data.organization.name }} · 服务端逐请求校验权限与组织范围。</p></div><a-space v-if="session.can('system:iam:write')"><a-button @click="create('role')">新增角色</a-button><a-button type="primary" @click="create('user')">新增账号</a-button></a-space></div>
    <a-alert v-if="error" type="error" :message="error" />
    <div class="panel"><div class="toolbar"><span class="eyebrow">组织成员</span><a-button :loading="loading" @click="load">刷新</a-button></div>
      <a-table :columns="columns" :data-source="data.users" row-key="id" :loading="loading" :scroll="{ x: 700 }">
        <template #bodyCell="{ column, record }">
          <span v-if="column.key === 'role'">{{ data.roles.find(role => role.id === record.roleId)?.name }}</span>
          <a-tag v-else-if="column.key === 'status'" :color="record.disabled ? 'default' : 'green'">{{ record.disabled ? '已停用' : '启用' }}</a-tag>
          <a-button v-else-if="column.key === 'action' && record.id !== session.user?.id && session.can('system:iam:write')" type="link" @click="create('access', record)">调整权限</a-button>
        </template>
      </a-table>
    </div>
    <div class="panel"><h2>角色权限</h2><a-collapse><a-collapse-panel v-for="role in data.roles" :key="role.id" :header="role.name"><a-space wrap><a-tag v-for="permission in role.permissions" :key="permission">{{ permission }}</a-tag><span v-if="!role.permissions.length">无业务权限</span></a-space></a-collapse-panel></a-collapse></div>
    <a-modal v-model:open="open" :title="mode === 'role' ? '新增角色' : mode === 'access' ? '调整账号权限' : '新增账号'" :footer="null" :mask-closable="!busy" :closable="!busy" @cancel="form.password = ''">
      <a-alert v-if="formError" type="error" :message="formError" />
      <a-form :model="form" layout="vertical" @finish="save">
        <a-form-item v-if="mode !== 'access'" :label="mode === 'role' ? '角色名称' : '姓名'" name="name" :rules="[{ required: true, whitespace: true, max: 60 }]"><a-input v-model:value="form.name" /></a-form-item>
        <template v-if="mode === 'user'">
          <a-form-item label="新账号" name="login" :rules="[{ required: true, pattern: /^[a-zA-Z0-9-]{3,60}$/, message: '请输入3至60位字母、数字或连字符' }]"><a-input v-model:value="form.login" autocomplete="off" /></a-form-item>
          <a-form-item label="初始密码" name="password" :rules="[{ required: true, min: 12, max: 128 }]"><a-input-password v-model:value="form.password" autocomplete="new-password" /></a-form-item>
        </template>
        <a-form-item v-if="mode !== 'role'" label="分配角色" name="roleId" :rules="[{ required: true }]"><a-select v-model:value="form.roleId" :options="data.roles.map(role => ({ value: role.id, label: role.name }))" /></a-form-item>
        <a-form-item v-else label="权限码"><a-select v-model:value="form.permissions" mode="multiple" :options="data.permissions.filter(session.can).map(value => ({ value, label: value }))" /></a-form-item>
        <a-form-item v-if="mode === 'access'" label="停用账号"><a-switch v-model:checked="form.disabled" /></a-form-item>
        <a-space><a-button :disabled="busy" @click="open = false; form.password = ''">取消</a-button><a-button type="primary" html-type="submit" :loading="busy">保存</a-button></a-space>
      </a-form>
    </a-modal>
  </section>
</template>
