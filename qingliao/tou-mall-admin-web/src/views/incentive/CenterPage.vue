<template>
  <tabbed-page :tabs="tabs" default-tab="board"/>
</template>

<script>
import TabbedPage from '@/views/common/TabbedPage'

export default {
  name: 'IncentiveCenter',
  components: { TabbedPage },
  data() {
    return {
      tabs: [
        { name: 'board', perm: 'incentiveCenter:board', label: '激励看板', component: () => import('@/views/incentive/dashboard/index') },
        { name: 'settlement', label: '月度结算', component: () => import('@/views/incentive/settlement/index') },
        {
          name: 'adjust',
          label: '结算调整',
          roles: ['超级管理员', '总助', '财务', 'admin'],
          component: () => import('@/views/incentive/adjust/index')
        },
        { name: 'training', perm: 'incentiveCenter:training', label: '培训认证', component: () => import('@/views/incentive/training/index') }
      ]
    }
  },
  created() {
    // 设置已独立为「激励设置」菜单，旧书签落到对应页面
    if (this.$route.query.tab === 'settings') {
      this.$router.replace('/salary/settings')
    }
  }
}
</script>