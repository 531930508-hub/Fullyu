import axios from 'axios'
import {Message, MessageBox} from 'element-ui'
import store from '../store'
import {getToken} from '@/utils/auth'
import Bus from "@/utils/Bus";
// 创建axios实例
const service = axios.create({
  baseURL: process.env.BASE_API, // api的base_url
  timeout: 1500000 // 请求超时时间
})

// request拦截器
service.interceptors.request.use(config => {
  if (store.getters.token) {
    config.headers['Authorization'] = getToken() // 让每个请求携带自定义token 请根据实际情况自行修改
  }
  const {method} = config
  if (method === 'get') {
    config = buildAuth(config)
  }
  return config
}, error => {
  // Do something with request error
  console.log(error) // for debug
  Promise.reject(error)
})

// respone拦截器
service.interceptors.response.use(
  response => {
    /**
     * code为非200是抛错 可结合自己业务进行修改
     */
    const res = response.data
    const headers = response.headers
    const contentType = headers['content-type']
    // 下载类请求（responseType: blob）后端用 JSON 返回业务错误时，body 也是 Blob，
    // 先解析出 message 再按普通业务错误处理，避免用户只看到空白报错
    if (response.config && response.config.responseType === 'blob' && res instanceof Blob
      && contentType && /^application\/json\b/i.test(contentType)) {
      return res.text().then(text => {
        let data = {}
        try {
          data = JSON.parse(text) || {}
        } catch (e) {
          data = {}
        }
        const message = data.message || '导出失败'
        if (!response.config.localError) {
          Message({message, type: 'error', duration: 3 * 1000})
        }
        const error = new Error(message)
        error.code = data.code
        error.serverRejected = true
        return Promise.reject(error)
      })
    }
    if (contentType && !/^application\/json\b/i.test(contentType)) {
      return response
    }
    if (res.code !== 200) {
      if (!response.config.localError) {
        Message({message: res.message, type: 'error', duration: 3 * 1000})
      }
      resyncShopScope(res.message)

      // 401:未登录;
      if (res.code === 401) {
        MessageBox.confirm('你已被登出，可以取消继续留在该页面，或者重新登录', '确定登出', {
          confirmButtonText: '重新登录',
          cancelButtonText: '取消',
          type: 'warning'
        }).then(() => {
          store.dispatch('Fed').then(() => {
            location.reload()// 为了重新实例化vue-router对象 避免bug
          })
        })
      }
      Bus.$emit('hideFullLoading')
      if (response.config.localError) {
        const error = new Error(res.message || '服务器拒绝本次修改')
        error.code = res.code
        error.serverRejected = true
        return Promise.reject(error)
      }
      return Promise.reject('error')
    } else {
      return response.data
    }
  },
  error => {
    console.log('err' + error)// for debug
    if (!error.config || !error.config.localError) {
      Message({message: error.message, type: 'error', duration: 3 * 1000})
    }
    if (error.response && [401, 403].includes(error.response.status)) error.serverRejected = true
    Bus.$emit('hideFullLoading')
    return Promise.reject(error)
  }
)

// 门店作用域被拒：登录时缓存的当前门店已经不在授权范围内（调店时段结束、账号被收回门店等）。
// 这里重新拉一次用户信息让 GetInfo 自己纠正门店，纠正成功后刷新页面按新门店重拉数据；
// 用标志位防止并发报错时反复重进。
const SHOP_SCOPE_DENIED = '无权访问该门店'
let shopScopeResyncing = false

function resyncShopScope(message) {
  if (shopScopeResyncing) return
  if (!message || String(message).indexOf(SHOP_SCOPE_DENIED) === -1) return
  shopScopeResyncing = true
  const before = store.getters.shopId
  store.dispatch('GetInfo').then(() => {
    if (store.getters.shopId !== before) {
      location.reload()
      return
    }
    shopScopeResyncing = false
  }).catch(() => {
    shopScopeResyncing = false
  })
}

function buildAuth(config) {
  const {params} = config
  const _params = new URLSearchParams()
  for (const key in params) {
    const value = params[key]
    if (value === undefined || value === null) {
      continue
    } else if (typeof value === 'string' && value.trim() === '') {
      continue
    } else if (Array.isArray(value) && key !== 'order') {
      for (const k in value) {
        _params.append(key, value[k])
      }
    } else if (typeof value === 'object') {
      _params.append(key, JSON.stringify(value))
    } else {
      _params.append(key, value)
    }
  }
  config.params = _params
  return config
}

export default service
