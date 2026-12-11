import request from '@/utils/request'

export default {
  page(params) {
    return request({
      url: '/jointBenefit/admin/page',
      method: 'get',
      params: params
    })
  },
  preview(orderSn) {
    return request({
      url: '/jointBenefit/admin/preview',
      method: 'get',
      params: {orderSn}
    })
  },
  refund(data) {
    return request({
      url: '/jointBenefit/admin/refund',
      method: 'post',
      data
    })
  },
  retry(orderSn) {
    return request({
      url: '/jointBenefit/admin/retry',
      method: 'post',
      data: {orderSn}
    })
  }
}