<template>
  <a-tag :color="conf.color">{{ conf.label }}</a-tag>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ status: string }>()

const MAP: Record<string, { color: string; label: string }> = {
  ACTUAL: { color: 'green', label: '实际' },
  ALLOCATED: { color: 'blue', label: '管理分摊' },
  PENDING: { color: 'orange', label: '待确认' },
  MISSING: { color: 'volcano', label: '缺失' },
  OK: { color: 'green', label: '正常' },
  WARNING: { color: 'orange', label: '警告' },
  BLOCKING: { color: 'red', label: '阻塞' },
}

const conf = computed(() => MAP[props.status] || { color: 'default', label: props.status })
</script>