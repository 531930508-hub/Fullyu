<template>
	<view class="jc-page" :class="localeClass()">
		<view class="jc-nav" :style="{ paddingTop: statusBar + 'px', height: customBar + 'px' }">
			<view class="jc-nav-row">
				<image class="jc-back" src="/static/icons/leftjiantou.png" mode="aspectFit" @click="goBack"></image>
				<text class="jc-nav-title">{{ t('联合权益') }}</text>
			</view>
		</view>

		<view class="jc-body" :style="{ paddingTop: customBar + 'px' }">
			<view v-if="loading && !data" class="jc-state">
				<view class="jc-spinner"></view>
				<text>{{ t('正在读取权益') }}</text>
			</view>

			<view v-else-if="needLogin" class="jc-state">
				<text class="jc-state-title">{{ t('登录后查看联合权益') }}</text>
				<text class="jc-state-desc">{{ t('权益与购买手机号绑定，登录后会自动领取待领取的权益。') }}</text>
				<button class="jc-btn primary" @click="goLogin">{{ t('去登录') }}</button>
			</view>

			<view v-else-if="error" class="jc-state">
				<text class="jc-state-title">{{ t('权益信息读取失败') }}</text>
				<text class="jc-state-desc">{{ error }}</text>
				<button class="jc-btn" @click="load()">{{ t('重新加载') }}</button>
			</view>

			<template v-else-if="data && data.hasOrder">
				<view class="jc-head">
					<view class="jc-head-top">
						<text class="jc-chip" :class="'tone-' + stateTone">{{ data.stateText }}</text>
						<text class="jc-sn">{{ t('订单号') }} {{ data.orderSn }}</text>
					</view>
					<text class="jc-amount">¥{{ data.amount }}</text>
					<text v-if="data.payTime" class="jc-time">{{ t('支付时间') }} {{ data.payTime }}</text>
					<text v-else class="jc-time">{{ t('支付完成后权益自动发放') }}</text>
					<text v-if="data.state === 'REFUNDED' && data.refundCents" class="jc-time">
						{{ t('已退款 ¥') }}{{ data.refundCents }}{{ data.refundTime ? ' · ' + data.refundTime : '' }}
					</text>
					<view v-if="data.testMode && data.state === 'CREATED'" class="jc-mock">
						<button class="jc-btn primary" @click="handleMockPay">{{ t('模拟支付') }}</button>
					</view>
					<view v-if="!data.testMode && data.state === 'CREATED'" class="jc-mock">
						<text class="jc-state-desc">{{ t('该订单还未支付，重新下单即可完成购买。') }}</text>
						<button class="jc-btn" @click="goProduct">{{ t('重新购买') }}</button>
					</view>
				</view>

				<view class="jc-items">
					<view v-for="(item, index) in data.items" :key="item.key" class="jc-item">
						<view class="jc-item-top">
							<text class="jc-item-no">{{ String(index + 1).padStart(2, '0') }}</text>
							<view class="jc-item-main">
								<text class="jc-item-title">{{ item.title }}</text>
								<text class="jc-item-status" :class="'tone-' + toneOf(item.status)">{{ item.statusText }}</text>
							</view>
							<button v-if="actionOf(item)" class="jc-action" @click="runAction(item)">{{ actionOf(item).label }}</button>
						</view>
						<text v-if="item.key === 'LOCAL_COUPONS'" class="jc-item-note">
							{{ t('预约 60 分钟服务时直接抵扣，无需兑换码。') }}
						</text>
						<text v-if="item.key === 'PUSH_PRESENCE'" class="jc-item-note">
							{{ t('¥299 抵用券：课程价不超过 299 元可全额抵扣，超过 299 元补差价。') }}
						</text>
						<text v-if="item.key === 'PUSH_SHIXU'" class="jc-item-note">
							{{ t('用购买手机号登录对应小程序后自动入账，无需兑换码。') }}
						</text>
					</view>
				</view>

				<view class="jc-notes">
					<text class="jc-note">· {{ t('权益使用情况在各小程序内查看，到店出示即可核销。') }}</text>
					<text class="jc-note">· {{ t('四项权益均未使用时支持整单退款，如需退款请联系客服。') }}</text>
					<text class="jc-note">· {{ t('发放失败的权益会自动重试，也可下拉刷新查看最新状态。') }}</text>
				</view>

				<view class="jc-rebuy-row">
					<button class="jc-btn primary" @click="goProduct">{{ t('再来一份') }}</button>
				</view>
			</template>

			<view v-else class="jc-state">
				<text class="jc-state-title">{{ t('还没有购买联合权益') }}</text>
				<text class="jc-state-desc">{{ t('¥499 一次购买：轻疗 60 分钟抵用券、在场 ¥299 课程抵用券、时叙免费茶饮与 Full愈大会员 90 天。') }}</text>
				<button class="jc-btn primary" @click="goProduct">{{ t('查看商品详情') }}</button>
			</view>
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
		onShow,
		onHide,
		onUnload,
		onPullDownRefresh
	} from '@dcloudio/uni-app'
	import {
		t,
		useLocale
	} from '../../../utils/locale'
	import cookie from '../../../utils/cookieUtil'
	import jointBenefitApi from '../../../api/jointBenefit'

	const { localeClass } = useLocale()
	const statusBar = ref(0)
	const customBar = ref(0)
	const orderSn = ref('')
	const loading = ref(true)
	const error = ref('')
	const needLogin = ref(false)
	const data = ref(null)
	let pollTimer = null
	let pollRemaining = 0
	let disposed = false

	const stateTone = computed(() => {
		const state = data.value && data.value.state
		if (state === 'ACTIVE') return 'ok'
		if (state === 'PARTIAL_FAILED') return 'warn'
		if (state === 'REFUNDED') return 'muted'
		return 'wait'
	})

	function toneOf(status) {
		if (status === 'SUCCESS' || status === 'READY' || status === 'USED') return 'ok'
		if (status === 'FAILED') return 'warn'
		if (status === 'REVOKED' || status === 'EXPIRED' || status === 'CANCELED') return 'muted'
		return 'wait'
	}

	function errorText(e) {
		if (typeof e === 'string' && e) return e
		return (e && e.message) || t('读取失败，请稍后重试')
	}

	function clearPoll() {
		if (pollTimer) {
			clearTimeout(pollTimer)
			pollTimer = null
		}
		pollRemaining = 0
	}

	function needsPolling() {
		const order = data.value
		if (!order || !order.hasOrder) return false
		if (order.state === 'CREATED' || order.state === 'PAID' || order.state === 'PARTIAL_FAILED') return true
		return (order.items || []).some((item) => item.status === 'PENDING' || item.status === 'RUNNING')
	}

	// 支付回调与权益发放都是异步的：先渲染「发放中」，再轮询十来次自动更新。
	function schedulePollIfNeeded() {
		clearPoll()
		if (!needsPolling()) return
		pollRemaining = 10
		const tick = async () => {
			if (disposed || pollRemaining <= 0) return
			pollRemaining -= 1
			await load(true)
			if (!disposed && needsPolling() && pollRemaining > 0) {
				pollTimer = setTimeout(tick, 3000)
			}
		}
		pollTimer = setTimeout(tick, 3000)
	}

	async function load(silent = false) {
		needLogin.value = !cookie.getToken()
		if (needLogin.value) {
			loading.value = false
			data.value = null
			return
		}
		if (!silent) {
			loading.value = true
			error.value = ''
		}
		try {
			const res = await jointBenefitApi.status(orderSn.value || '')
			data.value = res || {
				hasOrder: false
			}
			if (res && res.orderSn) orderSn.value = res.orderSn
			error.value = ''
			schedulePollIfNeeded()
		} catch (e) {
			if (!silent) error.value = errorText(e)
		} finally {
			loading.value = false
		}
	}

	function actionOf(item) {
		if (!item) return null
		if (item.key === 'LOCAL_COUPONS' && (item.status === 'READY' || item.status === 'USED')) {
			return {
				label: t('去预约'),
				type: 'booking'
			}
		}
		if (item.key === 'CRM_CARD' && item.status === 'READY') {
			return {
				label: t('查看会员卡'),
				type: 'member'
			}
		}
		if (item.key === 'PUSH_PRESENCE' && item.status === 'SUCCESS') {
			return {
				label: t('去使用'),
				type: 'presence'
			}
		}
		if (item.key === 'PUSH_SHIXU' && item.status === 'SUCCESS') {
			return {
				label: t('去使用'),
				type: 'shixu'
			}
		}
		return null
	}

	function runAction(item) {
		const action = actionOf(item)
		if (!action) return
		if (action.type === 'booking') {
			uni.navigateTo({
				url: '/pages/index/select-project'
			})
			return
		}
		if (action.type === 'member') {
			uni.navigateTo({
				url: '/pages/user/brand-member/brand-member'
			})
			return
		}
		if (action.type === 'presence') {
			jumpMiniProgram('wxa7572dea26f5f4e4', '/pages/assets/index')
			return
		}
		if (action.type === 'shixu') {
			jumpMiniProgram('wxd9e4e4568d1bc8bb', '/pages/index/index')
		}
	}

	/** 跳转目标小程序。联调期可在控制台执行
	 *  uni.setStorageSync('fy.joint.envVersion','trial') 指向体验版，正式环境默认 release。 */
	function jumpMiniProgram(appId, path) {
		let envVersion = 'release'
		try {
			const stored = uni.getStorageSync('fy.joint.envVersion')
			if (stored === 'trial' || stored === 'develop') envVersion = stored
		} catch (e) {
			// 存储不可用时按正式版跳转
		}
		uni.navigateToMiniProgram({
			appId,
			path,
			envVersion,
			fail: () => {
				uni.showToast({
					title: t('打开失败，请在微信中搜索「Full愈」小程序'),
					icon: 'none'
				})
			}
		})
	}

	async function handleMockPay() {
		if (!data.value || !data.value.orderSn) return
		uni.showLoading({
			title: t('模拟支付中'),
			mask: true
		})
		try {
			const res = await jointBenefitApi.mockPay(data.value.orderSn)
			uni.hideLoading()
			if (res && res.hasOrder) data.value = res
			schedulePollIfNeeded()
		} catch (e) {
			uni.hideLoading()
			uni.showToast({
				title: errorText(e),
				icon: 'none'
			})
		}
	}

	function goLogin() {
		uni.navigateTo({
			url: '/pages/login/login'
		})
	}

	function goProduct() {
		uni.navigateTo({
			url: '/pages/mall/joint-benefit/joint-benefit'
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

	onLoad((options) => {
		orderSn.value = (options && options.orderSn) || ''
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
		if (!disposed) void load()
	})

	onHide(() => {
		clearPoll()
	})

	onUnload(() => {
		disposed = true
		clearPoll()
	})

	onPullDownRefresh(async () => {
		await load(true)
		uni.stopPullDownRefresh()
	})
</script>

<style lang="less" scoped>
	.jc-page {
		min-height: 100vh;
		background: #F6F4F2;
		color: #3B3128;
	}

	.jc-nav {
		position: fixed;
		top: 0;
		left: 0;
		right: 0;
		z-index: 1000;
		background: #F6F4F2;
	}

	.jc-nav-row {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		height: 88rpx;
	}

	.jc-back {
		position: absolute;
		left: 12rpx;
		width: 64rpx;
		height: 64rpx;
	}

	.jc-nav-title {
		font-family: SourceHanSerifSC, 'Songti SC', serif;
		font-size: 32rpx;
		letter-spacing: 0.08em;
		color: #584219;
	}

	.jc-body {
		padding: 0 24rpx 80rpx;
	}

	.jc-state {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 20rpx;
		padding: 220rpx 40rpx;
		color: #8A6A40;
		text-align: center;
	}

	.jc-state-title {
		font-family: SourceHanSerifSC, 'Songti SC', serif;
		font-size: 34rpx;
		color: #584219;
	}

	.jc-state-desc {
		font-size: 24rpx;
		line-height: 38rpx;
		color: #8A6A40;
	}

	.jc-spinner {
		width: 44rpx;
		height: 44rpx;
		border-radius: 50%;
		border: 4rpx solid #E4C892;
		border-top-color: transparent;
		animation: jc-spin 0.8s linear infinite;
	}

	@keyframes jc-spin {
		to {
			transform: rotate(360deg);
		}
	}

	.jc-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		margin: 8rpx 0 0;
		padding: 0 52rpx;
		height: 80rpx;
		box-sizing: border-box;
		border-radius: 999rpx;
		font-size: 28rpx;
		border: 1rpx solid #584219;
		background: transparent;
		color: #584219;
	}

	.jc-btn::after,
	.jc-action::after {
		border: none;
	}

	.jc-btn.primary {
		border: none;
		color: #F3E9D8;
		background: #584219;
		box-shadow: 0 6px 14px -8px rgba(88, 66, 25, 0.9);
	}

	.jc-rebuy-row {
		display: flex;
		justify-content: center;
		margin-top: 36rpx;
	}

	.jc-head {
		display: flex;
		flex-direction: column;
		margin-top: 20rpx;
		padding: 30rpx 32rpx;
		border-radius: 20rpx;
		background: linear-gradient(150deg, #6B5326 0%, #584219 100%);
		color: #F3E9D8;
	}

	.jc-head-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.jc-chip {
		padding: 6rpx 20rpx;
		border-radius: 999rpx;
		font-size: 22rpx;
		font-weight: 600;
		letter-spacing: 0.06em;
	}

	.jc-chip.tone-ok {
		background: #E4C892;
		color: #4A3714;
	}

	.jc-chip.tone-warn {
		background: #F0B45A;
		color: #4A3714;
	}

	.jc-chip.tone-muted {
		background: rgba(243, 233, 216, 0.28);
		color: rgba(243, 233, 216, 0.82);
	}

	.jc-chip.tone-wait {
		background: rgba(243, 233, 216, 0.18);
		color: #F3E9D8;
	}

	.jc-sn {
		font-size: 20rpx;
		letter-spacing: 0.04em;
		color: rgba(243, 233, 216, 0.62);
		max-width: 420rpx;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.jc-amount {
		margin-top: 24rpx;
		font-size: 64rpx;
		font-weight: 600;
		color: #E4C892;
		line-height: 1;
	}

	.jc-time {
		margin-top: 12rpx;
		font-size: 22rpx;
		color: rgba(243, 233, 216, 0.7);
		letter-spacing: 0.04em;
	}

	.jc-mock {
		display: flex;
		align-items: center;
		gap: 20rpx;
		margin-top: 20rpx;
	}

	.jc-mock .jc-state-desc {
		color: rgba(243, 233, 216, 0.78);
		font-size: 22rpx;
	}

	.jc-items {
		margin-top: 24rpx;
		border-radius: 18rpx;
		overflow: hidden;
		background: #FFFFFF;
	}

	.jc-item {
		padding: 28rpx;
		border-bottom: 1rpx solid #EFEAE2;
	}

	.jc-item:last-child {
		border-bottom: none;
	}

	.jc-item-top {
		display: flex;
		align-items: flex-start;
	}

	.jc-item-no {
		font-family: SourceHanSerifSC, 'Songti SC', serif;
		font-size: 28rpx;
		color: #C9A96A;
		margin-right: 20rpx;
		line-height: 40rpx;
	}

	.jc-item-main {
		flex: 1;
		display: flex;
		flex-direction: column;
	}

	.jc-item-title {
		font-size: 28rpx;
		font-weight: 600;
		color: #584219;
		line-height: 40rpx;
	}

	.jc-item-status {
		margin-top: 6rpx;
		font-size: 23rpx;
		line-height: 34rpx;
	}

	.jc-item-status.tone-ok {
		color: #6B7F4B;
	}

	.jc-item-status.tone-warn {
		color: #C07A1C;
	}

	.jc-item-status.tone-muted {
		color: #A69A88;
	}

	.jc-item-status.tone-wait {
		color: #8A6A40;
	}

	.jc-action {
		display: flex;
		align-items: center;
		justify-content: center;
		margin: 0 0 0 16rpx;
		padding: 0 26rpx;
		height: 60rpx;
		box-sizing: border-box;
		border-radius: 999rpx;
		font-size: 24rpx;
		color: #F3E9D8;
		background: #584219;
		flex-shrink: 0;
	}

	.jc-item-note {
		display: block;
		margin-top: 12rpx;
		padding-left: 48rpx;
		font-size: 21rpx;
		line-height: 32rpx;
		color: #A69A88;
	}

	.jc-notes {
		display: flex;
		flex-direction: column;
		margin-top: 26rpx;
		padding: 0 8rpx;
	}

	.jc-note {
		font-size: 22rpx;
		line-height: 36rpx;
		color: #8A6A40;
		margin-bottom: 6rpx;
	}
</style>