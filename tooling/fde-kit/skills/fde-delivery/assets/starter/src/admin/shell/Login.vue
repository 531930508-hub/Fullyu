<script setup lang="ts">
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api } from './api'
import { useSession } from './session'
import { modules, navigationGroups } from '../modules/registry'
import { buildNavigation, firstPage } from './navigation'
const router = useRouter()
const session = useSession()
const form = reactive({ login: '', password: '' })
const busy = ref(false)
const error = ref('')
async function submit() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await api('/auth/login', form)
    form.password = ''
    await session.refresh()
    await router.replace(firstPage(buildNavigation([...navigationGroups, ...modules], permission => session.can(permission))))
  } catch (cause) { error.value = (cause as Error).message }
  finally { busy.value = false }
}
</script>

<template>
  <main class="login-page">
    <section class="panel login-panel">
      <p class="eyebrow">FDE · WORKSPACE</p>
      <h1>欢迎回到工作台</h1>
      <p class="subtitle">一个入口，处理申请、审批与日常协作。</p>
      <a-alert v-if="error" type="error" :message="error" role="alert" />
      <a-form layout="vertical" :model="form" @finish="submit">
        <a-form-item label="账号" name="login" :rules="[{ required: true, message: '请输入账号' }]">
          <a-input v-model:value="form.login" autocomplete="username" placeholder="请输入账号" size="large" />
        </a-form-item>
        <a-form-item label="密码" name="password" :rules="[{ required: true, message: '请输入密码' }]">
          <a-input-password v-model:value="form.password" autocomplete="current-password" placeholder="请输入密码" size="large" />
        </a-form-item>
        <a-button type="primary" html-type="submit" size="large" block :loading="busy">登录工作台</a-button>
      </a-form>
      <p class="login-note">本地基础能力演示 · 不连接生产服务<br>账号由初始化命令生成，无内置生产默认密码。</p>
    </section>
  </main>
</template>
