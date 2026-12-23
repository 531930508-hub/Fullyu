import { createApp } from 'vue'
import { createPinia } from 'pinia'
import Antd from 'ant-design-vue'
import App from './App.vue'
import router from './router'
import { setupPermDirective } from './directives/perm'
import { setupChunkReload } from './utils/chunkReload'
import { financeEn } from './views/finance/reports/i18n/financeEn'
import 'ant-design-vue/dist/reset.css'
import './assets/global.less'

setupChunkReload(router)

const app = createApp(App)
app.use(createPinia())
app.use(router)
app.use(Antd)
setupPermDirective(app)
app.directive('finance-en', financeEn)
app.mount('#app')
