import request from '@/utils/request'

export default {
  rules() {
    return request({url: '/giftCouponMonthly/rules', method: 'get'})
  },
  add(data) {
    return request({url: '/giftCouponMonthly/rules', method: 'post', data})
  },
  update(id, data) {
    return request({url: `/giftCouponMonthly/rules/${id}`, method: 'put', data})
  },
  remove(id) {
    return request({url: `/giftCouponMonthly/rules/${id}`, method: 'delete'})
  },
  run() {
    return request({url: '/giftCouponMonthly/run', method: 'post'})
  },
  issues(params) {
    return request({url: '/giftCouponMonthly/issues', method: 'get', params})
  }
}