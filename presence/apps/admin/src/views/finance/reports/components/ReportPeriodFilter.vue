<template>
  <div class="report-period-filter">
    <a-space wrap>
      <a-radio-group v-model:value="mode" size="small" button-style="solid" @change="onModeChange">
        <a-radio-button value="month">单月</a-radio-button>
        <a-radio-button value="range">区间</a-radio-button>
      </a-radio-group>
      <a-date-picker
        v-if="mode === 'month'"
        v-model:value="month"
        picker="month"
        allow-clear
        placeholder="自动取最新期间"
        @change="emitQuery"
      />
      <a-input
        v-else
        v-model:value="rangeText"
        allow-clear
        placeholder="YYYY-MM..YYYY-MM"
        style="width: 220px"
        @press-enter="emitQuery"
      />
      <a-select
        v-if="showEntity"
        v-model:value="entityCode"
        allow-clear
        placeholder="全部主体"
        style="width: 220px"
        @change="onEntityChange"
      >
        <a-select-option v-for="entity in entities" :key="entity.code" :value="entity.code">
          {{ entity.code }} · {{ entity.name }}
        </a-select-option>
      </a-select>
      <a-select
        v-if="showStore"
        v-model:value="storeName"
        allow-clear
        placeholder="全部门店"
        style="width: 180px"
        :options="storeOptions"
        @change="onStoreChange"
      />
      <a-button type="primary" @click="emitQuery">查询</a-button>
      <a-button @click="reset">重置</a-button>
    </a-space>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import dayjs, { type Dayjs } from 'dayjs'
import { message } from 'ant-design-vue'
import { financeGroupApi, type FgEntity, type FgStore } from '@/api/finance-group'
import type { ReportQuery } from '@/api/finance-reporting'

const props = withDefaults(
  defineProps<{ showEntity?: boolean; showStore?: boolean; initialPeriod?: string }>(),
  { showEntity: true, showStore: true },
)
const emit = defineEmits<{ (e: 'change', query: ReportQuery): void }>()

const mode = ref<'month' | 'range'>('month')
const month = ref<Dayjs | null>(null)
const rangeText = ref('')
const entityCode = ref<string | undefined>()
const storeName = ref<string | undefined>()

const entities = ref<FgEntity[]>([])
const stores = ref<FgStore[]>([])

const storeOptions = computed(() => {
  const source = entityCode.value
    ? stores.value.filter((store) => store.entityCode === entityCode.value)
    : stores.value
  return source.map((store) => ({ label: store.name, value: store.name }))
})

onMounted(async () => {
  if (props.initialPeriod) {
    if (props.initialPeriod.includes('..')) {
      mode.value = 'range'
      rangeText.value = props.initialPeriod
    } else if (/^\d{4}-\d{2}$/.test(props.initialPeriod)) {
      month.value = dayjs(`${props.initialPeriod}-01`)
    }
  }
  try {
    const [entityList, storeList] = await Promise.all([financeGroupApi.entities(), financeGroupApi.stores()])
    entities.value = entityList
    stores.value = storeList
  } catch {
    // 主体/门店加载失败不阻塞报表查询，保留手工期间筛选
  }
})

function onModeChange() {
  rangeText.value = ''
  month.value = null
}

function onEntityChange() {
  if (storeName.value && !storeOptions.value.some((item) => item.value === storeName.value)) {
    storeName.value = undefined
  }
}

function onStoreChange(value?: string) {
  if (!value || !props.showEntity) return
  const store = stores.value.find((item) => item.name === value)
  if (store) entityCode.value = store.entityCode
}

function emitQuery() {
  let period: string | undefined
  if (mode.value === 'month') {
    period = month.value ? month.value.format('YYYY-MM') : undefined
  } else {
    period = rangeText.value.trim() || undefined
    if (period && !/^\d{4}-\d{2}(\.\.\d{4}-\d{2})?$/.test(period)) {
      message.warning('期间格式应为 YYYY-MM 或 YYYY-MM..YYYY-MM')
      return
    }
  }
  emit('change', {
    period,
    entityCode: props.showEntity ? entityCode.value : undefined,
    storeName: props.showStore ? storeName.value : undefined,
  })
}

function reset() {
  mode.value = 'month'
  month.value = null
  rangeText.value = ''
  entityCode.value = undefined
  storeName.value = undefined
  emit('change', {})
}
</script>

<style scoped>
.report-period-filter {
  margin-bottom: 16px;
}
</style>