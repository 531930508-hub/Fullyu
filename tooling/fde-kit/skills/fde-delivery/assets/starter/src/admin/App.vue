<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import zhCN from 'ant-design-vue/es/locale/zh_CN'
import { message } from 'ant-design-vue'
import { modules, navigationGroups } from './modules/registry'
import SidebarMenu from './shell/SidebarMenu.vue'
import { ancestorKeys, buildNavigation, firstPage } from './shell/navigation'
import { useSession } from './shell/session'
import { api } from './shell/api'
const route = useRoute()
const router = useRouter()
const session = useSession()
const menu = computed(() => buildNavigation([...navigationGroups, ...modules], permission => session.can(permission)))
const home = computed(() => firstPage(menu.value))
const collapsed = ref(false)
const mobileQuery = window.matchMedia('(max-width: 767px)')
const mobile = ref(mobileQuery.matches)
const drawerOpen = ref(false)
const menuToggle = ref<{ $el: HTMLButtonElement } | null>(null)
function afterDrawerChange(open: boolean) { if (!open) menuToggle.value?.$el.focus() }
const openKeys = ref<string[]>([])
const menuExpanded = computed(() => mobile.value ? drawerOpen.value : !collapsed.value)
function toggleMenu() { if (mobile.value) drawerOpen.value = !drawerOpen.value; else collapsed.value = !collapsed.value }
function resizeMenu() { mobile.value = mobileQuery.matches; drawerOpen.value = false }
watch(() => session.user?.id, () => { openKeys.value = ancestorKeys(menu.value, route.path) })
watch(() => route.path, path => { openKeys.value = [...new Set([...openKeys.value, ...ancestorKeys(menu.value, path)])]; drawerOpen.value = false }, { immediate: true })
watch(menu, items => { openKeys.value = [...new Set([...openKeys.value, ...ancestorKeys(items, route.path)])] })
const passwordOpen = ref(false)
const busy = ref(false)
const password = reactive({ currentPassword: '', newPassword: '', confirmation: '' })
const error = ref('')
const theme = { token: { colorPrimary: '#725346', colorLink: '#725346', colorText: '#302a26', borderRadius: 8, fontFamily: 'PingFang SC, Microsoft YaHei, sans-serif' } }
function expire() { session.user = null; void router.replace('/login') }
onMounted(() => { window.addEventListener('fde:expired', expire); mobileQuery.addEventListener('change', resizeMenu) })
onUnmounted(() => { window.removeEventListener('fde:expired', expire); mobileQuery.removeEventListener('change', resizeMenu) })
function openPassword() { Object.assign(password, { currentPassword: '', newPassword: '', confirmation: '' }); error.value = ''; passwordOpen.value = true }
async function logout() {
  try { await api('/auth/logout', {}); expire() }
  catch (cause) { message.error((cause as Error).message) }
}
async function changePassword() {
  error.value = ''
  if (password.newPassword !== password.confirmation) { error.value = '两次新密码不一致'; return }
  busy.value = true
  try {
    await api('/auth/password', { currentPassword: password.currentPassword, newPassword: password.newPassword })
    passwordOpen.value = false
    Object.assign(password, { currentPassword: '', newPassword: '', confirmation: '' })
    message.success('密码已更新，所有旧会话已失效，请重新登录')
    expire()
  } catch (cause) { error.value = (cause as Error).message }
  finally { busy.value = false }
}
</script>

<template>
  <a-config-provider :locale="zhCN" :theme="theme" :auto-insert-space-in-button="false">
    <router-view v-if="route.path === '/login'" />
    <div v-else class="shell" :class="{ 'shell-collapsed': collapsed }">
      <a-drawer v-if="mobile" v-model:open="drawerOpen" title="主导航" placement="left" :width="236" class="navigation-drawer" :body-style="{ padding: 0 }" @after-open-change="afterDrawerChange">
        <sidebar-menu v-model:open-keys="openKeys" :menu="menu" :collapsed="false" :selected-path="route.path" :home="home" @navigate="drawerOpen = false" />
      </a-drawer>
      <aside v-else class="sidebar">
        <sidebar-menu v-model:open-keys="openKeys" :menu="menu" :collapsed="collapsed" :selected-path="route.path" :home="home" />
      </aside>
      <div class="workspace">
        <header class="topbar">
          <a-space><a-button ref="menuToggle" class="menu-toggle" :aria-label="menuExpanded ? '收起菜单' : '展开菜单'" :aria-expanded="menuExpanded" @click="toggleMenu">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 5h16M4 12h16M4 19h16" /><path :d="menuExpanded ? 'M9 8l-4 4 4 4' : 'M5 8l4 4-4 4'" /></svg>
          </a-button><span class="topbar-title">本地参考环境 / 数据按组织隔离</span></a-space>
          <a-space wrap><span>{{ session.user?.name }}</span><a-button @click="openPassword">修改密码</a-button><a-button @click="logout">退出登录</a-button></a-space>
        </header>
        <main><router-view /></main>
      </div>
    </div>
    <a-modal v-model:open="passwordOpen" title="修改密码" :footer="null" :mask-closable="!busy">
      <a-alert v-if="error" type="error" :message="error" />
      <a-form layout="vertical" :model="password" @finish="changePassword">
        <a-form-item label="原密码" name="currentPassword" :rules="[{ required: true }]"><a-input-password v-model:value="password.currentPassword" autocomplete="current-password" /></a-form-item>
        <a-form-item label="新密码" name="newPassword" :rules="[{ required: true, min: 12, max: 128, message: '请设置12至128位密码' }]"><a-input-password v-model:value="password.newPassword" autocomplete="new-password" /></a-form-item>
        <a-form-item label="确认新密码" name="confirmation" :rules="[{ required: true }]"><a-input-password v-model:value="password.confirmation" autocomplete="new-password" /></a-form-item>
        <a-space><a-button :disabled="busy" @click="passwordOpen = false">取消</a-button><a-button type="primary" html-type="submit" :loading="busy">保存并重新登录</a-button></a-space>
      </a-form>
    </a-modal>
  </a-config-provider>
</template>
