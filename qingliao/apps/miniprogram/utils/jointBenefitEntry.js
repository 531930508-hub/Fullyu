import cookie from './cookieUtil'
import jointBenefitApi from '../api/jointBenefit'

const PRODUCT_PAGE = '/pages/mall/joint-benefit/joint-benefit'
const CENTER_PAGE = '/pages/mall/joint-benefit/center'
// 已付款（含发放中/部分失败）进权益中心；未购买、未支付、已退款都直接进商品页。
const OWNED_STATES = ['PAID', 'ACTIVE', 'PARTIAL_FAILED']

export async function openJointBenefitEntry() {
	if (!cookie.getToken()) {
		uni.navigateTo({ url: PRODUCT_PAGE })
		return
	}
	let status = null
	try {
		status = await jointBenefitApi.status()
	} catch (e) {
		status = null
	}
	if (status && status.hasOrder && OWNED_STATES.includes(status.state)) {
		const query = status.orderSn ? `?orderSn=${status.orderSn}` : ''
		uni.navigateTo({ url: CENTER_PAGE + query })
		return
	}
	uni.navigateTo({ url: PRODUCT_PAGE })
}