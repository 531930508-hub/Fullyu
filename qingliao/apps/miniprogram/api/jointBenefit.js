import http from '../utils/fetch'

export default {
    /** 创建 499 联合权益订单；真实环境返回汇付小程序支付参数，测试环境返回 testMode。 */
    create(data) {
        return http.post({
            url: '/jointBenefit/order',
            data,
            // 页面统一 toast，避免拦截器再弹一条
            showErrorMessage: false
        })
    },
    /** 测试环境模拟支付：服务端直接进入权益发放，不调用汇付。 */
    mockPay(orderSn) {
        return http.post({
            url: '/jointBenefit/order/mock',
            data: {orderSn},
            showErrorMessage: false
        })
    },
    /** 权益中心状态：不传 orderSn 时取最近一笔订单。 */
    status(orderSn) {
        return http.get({
            url: '/jointBenefit/status',
            params: orderSn ? {orderSn} : {},
            showErrorMessage: false
        })
    }
}