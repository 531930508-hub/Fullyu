import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { Alert, Button, Checkbox, Collapse, ConfigProvider, Descriptions, Drawer, Empty, Form, Input, Menu, Modal, Result, Select, Space, Switch, Table, Tag } from 'ant-design-vue'
import 'ant-design-vue/dist/reset.css'
import './theme.css'
import App from './App.vue'
import { router } from './shell/router'

const app = createApp(App).use(createPinia()).use(router)
for (const component of [Alert, Button, Checkbox, Collapse, ConfigProvider, Descriptions, Drawer, Empty, Form, Input, Menu, Modal, Result, Select, Space, Switch, Table, Tag]) app.use(component)
app.mount('#app')
