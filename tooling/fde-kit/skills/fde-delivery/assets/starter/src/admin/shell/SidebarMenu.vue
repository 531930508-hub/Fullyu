<script setup lang="ts">
import { computed, h, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { ItemType } from 'ant-design-vue'
import { brand } from '../modules/registry'
import type { NavigationNode } from './navigation'

const props = defineProps<{ menu: NavigationNode[]; collapsed: boolean; openKeys: string[]; selectedPath: string; home: string }>()
const emit = defineEmits<{ 'update:openKeys': [keys: string[]]; navigate: [] }>()
const router = useRouter()
const popupKeys = ref<string[]>([])
const activeOpenKeys = computed(() => props.collapsed ? popupKeys.value : props.openKeys)
watch(() => props.collapsed, () => { popupKeys.value = [] })
function toggleGroup(event: MouseEvent, key: string) {
  event.stopPropagation()
  updateOpen(activeOpenKeys.value.includes(key) ? activeOpenKeys.value.filter(item => item !== key) : [...activeOpenKeys.value, key])
}
function navigate(event: MouseEvent, path: string) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  emit('navigate')
  void router.push(path)
}
const iconPaths: Record<string, string> = {
  work: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  system: 'M4 7h16 M4 17h16 M8 4v6 M16 14v6',
}
function items(nodes: NavigationNode[], depth = 1): ItemType[] {
  return nodes.map(node => ({
    key: node.key,
    label: node.path ? h('a', { href: router.resolve(node.path).href, 'aria-current': props.selectedPath === node.path ? 'page' : undefined, onClick: (event: MouseEvent) => navigate(event, node.path!) }, node.title) : h('button', { type: 'button', class: 'nav-group-toggle', 'aria-label': node.title, 'aria-expanded': activeOpenKeys.value.includes(node.key), onClick: (event: MouseEvent) => toggleGroup(event, node.key) }, node.title),
    title: node.title,
    class: `nav-level-${depth}`,
    popupClassName: 'navigation-popup',
    icon: depth === 1 ? () => h('svg', { viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7, 'aria-hidden': true }, [h('path', { d: iconPaths[node.key] ?? iconPaths.work })]) : undefined,
    children: node.children ? items(node.children, depth + 1) : undefined,
  }))
}
const menuItems = computed(() => items(props.menu))
function updateOpen(keys: (string | number)[]) {
  if (props.collapsed) popupKeys.value = keys.map(String)
  else emit('update:openKeys', keys.map(String))
}
function activateItem(info: { key: string | number; domEvent: MouseEvent | KeyboardEvent }) {
  const event = info.domEvent
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  emit('navigate')
  void router.push(String(info.key))
}
</script>

<template>
  <router-link :to="home" class="brand" :class="{ 'brand-collapsed': collapsed }" :aria-label="`${brand.name}，返回首页`" @click="emit('navigate')">
    <span v-if="collapsed" class="brand-mark" aria-hidden="true">{{ brand.mark }}</span>
    <span v-else class="brand-full">{{ brand.name }}<small>{{ brand.subtitle }}</small></span>
  </router-link>
  <nav class="navigation" aria-label="主导航">
    <a-menu mode="inline" :items="menuItems" :inline-indent="20" :inline-collapsed="collapsed" :open-keys="activeOpenKeys" :selected-keys="[selectedPath]" @open-change="updateOpen" @click="activateItem" />
  </nav>
</template>
