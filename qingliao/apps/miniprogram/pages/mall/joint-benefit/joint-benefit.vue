<template>
	<view class="jb-page" :class="localeClass()">
		<view class="jb-nav" :style="{ paddingTop: statusBar + 'px', height: customBar + 'px' }">
			<view class="jb-nav-row">
				<image class="jb-back" src="/static/icons/leftjiantou.png" mode="aspectFit" @click="goBack"></image>
				<text class="jb-nav-title">{{ t('联合权益') }}</text>
			</view>
		</view>

		<view class="jb-body" :style="{ paddingTop: customBar + 'px' }">
			<view class="jb-hero">
				<text class="jb-eyebrow">FULL YU · JOINT BENEFITS</text>
				<text class="jb-title serif">{{ t('联合权益') }}</text>
				<text class="jb-sub">{{ t('轻疗 · 在场 · 时叙 三店通用') }}</text>
				<view class="jb-price-row">
					<text class="jb-yuan">¥</text>
					<text class="jb-price">499</text>
					<text class="jb-price-note">{{ t('一次购买 · 四项权益') }}</text>
				</view>
			</view>

			<view v-if="orderBanner" class="jb-order" @click="goCenter">
				<text class="jb-order-text">{{ orderBanner }}</text>
				<text class="jb-order-link">{{ t('查看权益') }}</text>
			</view>

			<view class="jb-section">
				<text class="jb-section-title serif">{{ t('四项权益') }}</text>
				<view class="jb-items">
					<view v-for="item in benefits" :key="item.no" class="jb-item">
						<text class="jb-item-no">{{ item.no }}</text>
						<view class="jb-item-main">
							<view class="jb-item-head">
								<text class="jb-item-title">{{ item.title }}</text>
								<text class="jb-item-tag">{{ item.tag }}</text>
							</view>
							<text class="jb-item-desc">{{ item.desc }}</text>
						</view>
					</view>
				</view>
			</view>

			<view class="jb-section">
				<text class="jb-section-title serif">{{ t('购买与使用说明') }}</text>
				<view class="jb-rules">
					<text v-for="(rule, index) in rules" :key="index" class="jb-rule">· {{ rule }}</text>
				</view>
			</view>

			<view class="jb-foot-space"></view>
		</view>

		<view class="jb-bar">
			<view class="jb-bar-price">
				<text class="jb-bar-yuan">¥</text>
				<text class="jb-bar-amount">499</text>
			</view>
			<button class="jb-buy" :disabled="submitting" @click="handleBuy">
				{{ submitting ? t('正在创建支付单…') : t('立即购买') }}
			</button>
		</view>
	</view>
</template>

<script setup>
	import {
		ref,
		computed
	} from 'vue'
	import {
		onLoad,
		onShow
	} from '@dcloudio/uni-app'
	import {
		t,
		useLocale
	} from '../../../utils/locale'
	import cookie from '../../../utils/cookieUtil'
	import payApi from '../../../api/pay'
	import jointBenefitApi from '../../../api/jointBenefit'

	const { localeClass } = useLocale()
	const statusBar = ref(0)
	const customBar = ref(0)
	const submitting = ref(false)
	const latest = ref(null)

	const benefits = computed(() => [{
			no: '01',
			title: t('轻疗 · 60 分钟抵用券'),
			tag: t('支付后到账'),
			desc: t('支付成功即发到「我的卡券」，预约 60 分钟服务时直接抵扣。')
		},
		{
			no: '02',
			title: t('Full愈大会员 · 90 天'),
			tag: t('自动开通'),
			desc: t('三店通用的 Full愈大会员身份，支付成功后自动开卡，有效期 90 天。')
		},
		{
			no: '03',
			title: t('在场 · ¥299 课程抵用券'),
			tag: t('登录领取'),
			desc: t('打开「在场」小程序登录后自动到账。课程价不超过 299 元可直接全额抵扣，超过 299 元的部分补差价。适用课程以在场公示为准。')
		},
		{
			no: '04',
			title: t('时叙 · 免费茶饮 ×1'),
			tag: t('登录领取'),
			desc: t('打开「时叙」小程序登录后自动到账，可免费兑换一杯茶饮，适用饮品以时叙门店为准。')
		}
	])

	const rules = computed(() => [
		t('抵用券有效期 180 天，会员有效期 90 天，均自支付成功起算。'),
		t('待领取权益需在有效期内用购买手机号登录对应小程序，系统自动入账，无需兑换码。'),
		t('四项权益均未使用时支持整单退款；任一权益使用或会员卡开通后不可退款，会员卡不支持单独退款。'),
		t('本商品为线下到店服务与饮品权益，购买前请确认微信与手机号为本人使用。')
	])

	const orderBanner = computed(() => {
		const order = latest.value
		if (!order || !order.hasOrder) return ''
		if (order.state === 'CREATED') return t('有一笔待支付的联合权益订单')
		if (order.state === 'REFUNDED') return t('上一笔联合权益订单已退款')
		return t('已购买联合权益：') + (order.stateText || '')
	})

	function errorText(e) {
		if (typeof e === 'string' && e) return e
		return (e && e.message) || t('支付发起失败，请稍后重试')
	}

	function loginOpenId() {
		return new Promise((resolve, reject) => {
			uni.login({
				provider: 'weixin',
				success: (res) => {
					if (!res || !res.code) {
						reject(new Error(t('微信登录失败，请重试')))
						return
					}
					payApi.getOpenId({
						wxCode: res.code
					}).then((data) => {
						const openId = data && data.openId
						if (!openId) {
							reject(new Error(t('微信支付身份获取失败，请重试')))
							return
						}
						resolve(openId)
					}).catch(() => reject(new Error(t('微信支付身份获取失败，请重试'))))
				},
				fail: () => reject(new Error(t('微信登录失败，请重试')))
			})
		})
	}

	async function loadLatest() {
		if (!cookie.getToken()) {
			latest.value = null
			return
		}
		try {
			latest.value = await jointBenefitApi.status()
		} catch (e) {
			// 入口横幅只是辅助信息，读不到不打断购买
			latest.value = null
		}
	}

	async function handleBuy() {
		if (submitting.value) return
		if (!cookie.getToken()) {
			uni.navigateTo({
				url: '/pages/login/login'
			})
			return
		}
		submitting.value = true
		uni.showLoading({
			title: t('正在创建支付单'),
			mask: true
		})
		try {
			// 测试环境由服务端在下单响应里返回 testMode，此时不取 openId 也能买。
			let openId = ''
			let openIdError = null
			try {
				openId = await loginOpenId()
			} catch (e) {
				openIdError = e
			}
			const created = await jointBenefitApi.create(openId ? {
				openId
			} : {})
			if (!created || !created.orderSn) {
				throw new Error(t('支付单创建失败，请稍后重试'))
			}
			if (created.testMode) {
				uni.showLoading({
					title: t('模拟支付中'),
					mask: true
				})
				const status = await jointBenefitApi.mockPay(created.orderSn)
				uni.hideLoading()
				if (!status || !status.hasOrder || status.state === 'CREATED') {
					throw new Error((status && status.stateText) || t('模拟支付未完成，请在权益中心查看'))
				}
				uni.showToast({
					title: t('模拟支付成功'),
					icon: 'none'
				})
				uni.redirectTo({
					url: `/pages/mall/joint-benefit/center?orderSn=${created.orderSn}`
				})
				return
			}
			if (openIdError) throw openIdError
			if (!created.payParams) {
				throw new Error(t('支付参数缺失，请稍后重试'))
			}
			uni.hideLoading()
			uni.requestPayment({
				provider: 'wxpay',
				...created.payParams,
				success: () => {
					uni.redirectTo({
						url: `/pages/mall/joint-benefit/center?orderSn=${created.orderSn}`
					})
				},
				fail: (err) => {
					const cancelled = !!(err && err.errMsg && err.errMsg.indexOf('cancel') >= 0)
					uni.showToast({
						title: cancelled ? t('已取消支付') : t('支付未完成，可稍后在权益中心查看'),
						icon: 'none'
					})
					void loadLatest()
				}
			})
		} catch (e) {
			uni.hideLoading()
			uni.showToast({
				title: errorText(e),
				icon: 'none'
			})
			void loadLatest()
		} finally {
			submitting.value = false
		}
	}

	function goCenter() {
		if (latest.value && latest.value.orderSn) {
			uni.navigateTo({
				url: `/pages/mall/joint-benefit/center?orderSn=${latest.value.orderSn}`
			})
			return
		}
		uni.navigateTo({
			url: '/pages/mall/joint-benefit/center'
		})
	}

	function goBack() {
		const pages = getCurrentPages()
		if (pages && pages.length > 1) {
			uni.navigateBack()
			return
		}
		uni.switchTab({
			url: '/pages/user/index'
		})
	}

	onLoad(() => {
		const system = uni.getSystemInfoSync()
		statusBar.value = (system && system.statusBarHeight) || 20
		// #ifdef MP-WEIXIN
		const menu = wx.getMenuButtonBoundingClientRect()
		customBar.value = menu.bottom + menu.top - system.statusBarHeight
		// #endif
		// #ifndef MP-WEIXIN
		customBar.value = statusBar.value + 44
		// #endif
	})

	onShow(() => {
		void loadLatest()
	})
</script>

<style lang="less" scoped>
	.jb-page {
		min-height: 100vh;
		background: #F6F4F2;
		color: #3B3128;
	}

	.serif {
		font-family: SourceHanSerifSC, 'Songti SC', serif;
	}

	.jb-nav {
		position: fixed;
		top: 0;
		left: 0;
		right: 0;
		z-index: 1000;
		background: #F6F4F2;
	}

	.jb-nav-row {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		height: 88rpx;
	}

	.jb-back {
		position: absolute;
		left: 12rpx;
		width: 64rpx;
		height: 64rpx;
	}

	.jb-nav-title {
		font-family: SourceHanSerifSC, 'Songti SC', serif;
		font-size: 32rpx;
		letter-spacing: 0.08em;
		color: #584219;
	}

	.jb-body {
		padding: 0 24rpx 200rpx;
	}

	.jb-hero {
		display: flex;
		flex-direction: column;
		padding: 36rpx 40rpx 44rpx;
		border-radius: 20rpx;
		background: linear-gradient(150deg, #6B5326 0%, #584219 100%);
		color: #F3E9D8;
	}

	.jb-eyebrow {
		font-size: 20rpx;
		letter-spacing: 0.18em;
		color: rgba(243, 233, 216, 0.6);
	}

	.jb-title {
		margin-top: 14rpx;
		font-size: 52rpx;
		letter-spacing: 0.12em;
	}

	.jb-sub {
		margin-top: 10rpx;
		font-size: 24rpx;
		letter-spacing: 0.08em;
		color: rgba(243, 233, 216, 0.78);
	}

	.jb-price-row {
		display: flex;
		align-items: baseline;
		margin-top: 30rpx;
	}

	.jb-yuan {
		font-size: 30rpx;
		color: #E4C892;
	}

	.jb-price {
		margin-left: 6rpx;
		font-size: 76rpx;
		font-weight: 600;
		color: #E4C892;
		line-height: 1;
	}

	.jb-price-note {
		margin-left: 16rpx;
		font-size: 22rpx;
		letter-spacing: 0.06em;
		color: rgba(243, 233, 216, 0.66);
	}

	.jb-order {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 20rpx;
		padding: 22rpx 28rpx;
		border-radius: 14rpx;
		background: #FBF3E4;
		border: 1rpx solid #EAD9B8;
	}

	.jb-order-text {
		font-size: 24rpx;
		color: #7A5C1F;
	}

	.jb-order-link {
		font-size: 24rpx;
		font-weight: 600;
		color: #584219;
	}

	.jb-section {
		margin-top: 36rpx;
	}

	.jb-section-title {
		font-size: 32rpx;
		letter-spacing: 0.08em;
		color: #584219;
	}

	.jb-items {
		margin-top: 18rpx;
		border-radius: 18rpx;
		overflow: hidden;
		background: #FFFFFF;
	}

	.jb-item {
		display: flex;
		align-items: flex-start;
		padding: 28rpx 28rpx;
		border-bottom: 1rpx solid #EFEAE2;
	}

	.jb-item:last-child {
		border-bottom: none;
	}

	.jb-item-no {
		font-family: SourceHanSerifSC, 'Songti SC', serif;
		font-size: 30rpx;
		color: #C9A96A;
		margin-right: 22rpx;
		line-height: 44rpx;
	}

	.jb-item-main {
		flex: 1;
		display: flex;
		flex-direction: column;
	}

	.jb-item-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.jb-item-title {
		font-size: 28rpx;
		font-weight: 600;
		color: #584219;
	}

	.jb-item-tag {
		font-size: 20rpx;
		color: #8A6A40;
		background: #F3E9D8;
		border-radius: 999rpx;
		padding: 4rpx 14rpx;
		flex-shrink: 0;
		margin-left: 12rpx;
	}

	.jb-item-desc {
		margin-top: 10rpx;
		font-size: 23rpx;
		line-height: 36rpx;
		color: #8A6A40;
	}

	.jb-rules {
		margin-top: 18rpx;
		display: flex;
		flex-direction: column;
		border-radius: 18rpx;
		background: #FFFFFF;
		padding: 26rpx 28rpx;
	}

	.jb-rule {
		font-size: 23rpx;
		line-height: 38rpx;
		color: #8A6A40;
		margin-bottom: 10rpx;
	}

	.jb-rule:last-child {
		margin-bottom: 0;
	}

	.jb-foot-space {
		height: 40rpx;
	}

	.jb-bar {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 18rpx 32rpx calc(18rpx + env(safe-area-inset-bottom));
		background: #FFFFFF;
		box-shadow: 0 -6rpx 24rpx rgba(88, 66, 25, 0.08);
		z-index: 999;
	}

	.jb-bar-price {
		display: flex;
		align-items: baseline;
	}

	.jb-bar-yuan {
		font-size: 26rpx;
		color: #584219;
	}

	.jb-bar-amount {
		margin-left: 4rpx;
		font-size: 48rpx;
		font-weight: 600;
		color: #584219;
	}

	.jb-buy {
		display: flex;
		align-items: center;
		justify-content: center;
		margin: 0;
		padding: 0 64rpx;
		height: 88rpx;
		box-sizing: border-box;
		border-radius: 999rpx;
		font-size: 30rpx;
		font-weight: 600;
		letter-spacing: 0.1em;
		color: #F3E9D8;
		background: #584219;
		box-shadow: 0 6px 14px -8px rgba(88, 66, 25, 0.9);
	}

	.jb-buy::after {
		border: none;
	}

	.jb-buy[disabled] {
		opacity: 0.6;
		color: #F3E9D8;
	}
</style>