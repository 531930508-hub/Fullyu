<template>
  <view class="login" :class="localeClass()">
    <view class="logo">
      <image src="/static/Logo.png" mode="aspectFit"></image>
    </view>

		<view class="login-form">
			<button class="btn btn-modify wx-login-btn" :loading="state.isLoading" @click="showAgreedModal" :open-type="isAgreed? 'getPhoneNumber' : ''"  @getphonenumber="onGetPhoneNumber">
				<text>{{ t('手机号快捷登录') }}</text>
			</button>
			<view class="mt-4" style="text-align: right;">
				<text class="text-[#584219]" @click="go_back()">{{ t('暂不登录') }}</text>
			</view>
		</view>

    <view class="agreement">
      <checkbox-group @change="onAgreementChange">
        <label>
          <checkbox :checked="isAgreed" color="#584219" />
          <text>{{ t('我已阅读并同意') }}</text>
          <text class="link"  @click.stop="openAgreement">{{ t('《用户协议》') }}</text>
          <text>{{ t('和') }}</text>
          <text class="link" @click.stop="openPrivacy">{{ t('《隐私政策》') }}</text>
        </label>
      </checkbox-group>
    </view>

    <uni-popup ref="agreedPopup" mode="center">
      <view style="width: 80vw;border-radius: 20rpx;;background: #fff">
        <view class="pt-3">
          <view class="popup-title">{{ t('请先阅读并同意') }}</view>
          <view class="popup-content">
            <text class="link" @click="openAgreement">{{ t('《用户协议》') }}</text>
            <text>{{ t('和') }}</text>
            <text class="link" @click="openPrivacy">{{ t('《隐私政策》') }}</text>
          </view>
          <view class="btn-con">
            <view class="flex-1">
              <button class="" @click="closePopup">
                <view>{{ t('拒绝') }}</view>
              </button>
            </view>
            <view class="flex-1" @touchstart="beforeClick">
              <button class="" open-type="getPhoneNumber" @getphonenumber="onGetPhoneNumber">
                <view>{{ t('同意') }}</view>
              </button>
            </view>
          </view>
        </view>
      </view>
    </uni-popup>
  </view>
</template>



<script setup>
	import { t } from '../../utils/locale'
import {onMounted, ref, getCurrentInstance, reactive, toRefs} from 'vue'
import {onLoad} from "@dcloudio/uni-app"
import customerApi from '../../api/customer'
import payUtils from "../../utils/payUtils";
import cookie from "../../utils/cookieUtil"
import UniPopup from "../../uni_modules/uni-popup/components/uni-popup/uni-popup.vue";
import { claimGiftCode, takePendingGift } from "../../api/brandMember";
import { MEMBER_SYNC, readMemberSummaryCache, setMemberSyncState } from "../../utils/memberSync";
import { takeSharedInvitationCode, clearSharedInvitationCode } from "../../utils/share";

const {proxy} = getCurrentInstance()
const vm = proxy

const phone = ref(cookie.getPhone())

const wxCode = ref('')
const invitationCode = ref('')

const agreedPopup = ref(null)

// 状态定义
const state = reactive({
  isAgreed: false,
  isLoading: false
});

// 解构状态以便在模板中使用
const { isAgreed, isLoading } = toRefs(state);

onLoad((options) => {
  if (options) {
    const {scene, invitationCode: invitationCodeFromOptions} = options
    if (scene) {
      // scene值为动态小程序码分享的
      invitationCode.value = decodeURIComponent(scene)
    } else if (invitationCodeFromOptions) {
      invitationCode.value = decodeURIComponent(invitationCodeFromOptions)
    }
  } else {
    invitationCode.value = ''
  }
  // 邀请卡已改为落首页，邀请码先存在本地，等用户在这里真正登录时再用
  if (!invitationCode.value) {
    invitationCode.value = takeSharedInvitationCode()
  }
})

const go_back = () => {
	// 分享卡直接打开登录页时页面栈只有一页，退不出去就回首页
	if (getCurrentPages().length > 1) {
		uni.navigateBack(-1)
	} else {
		uni.switchTab({ url: '/pages/index/index' })
	}
}

const showPopup = () => {
  console.log(agreedPopup.value);
  agreedPopup.value.open('center')
}

const closePopup = () => {
  agreedPopup.value.close()
}

const submitPopup = () => {
  isAgreed.value = true
  agreedPopup.value.close()
}

const showAgreedModal = () => {
  if (isAgreed.value) {
    return
  }
  showPopup()
}

const beforeClick = () =>{
  submitPopup()
  uni.login({
    provider: 'weixin',
    success: function(loginRes) {
      console.log("loginRes",loginRes);
      wxCode.value = loginRes.code;
    }
  });
}

const onGetPhoneNumber = async (e) => {
  // 连点保护：登录接口会落库，重复提交会重复创建客户
  if (state.isLoading) {
    return
  }
  if (e.detail.errMsg === 'getPhoneNumber:ok') {
    if (!e.detail.encryptedData) {
      return uni.showToast({
        title:t('获取手机号失败'),
        icon:'none'
      })
    }

    state.isLoading = true
    try {
      let phone = await payUtils.getPhone(e.detail,wxCode.value)
      //手动默认用户
      //phone='15735640028'
      // 发送至后端
      await login(phone)
    } finally {
      state.isLoading = false
    }
  } else {
    return uni.showToast({
      title:t('用户拒绝授权'),
      icon:'error'
    })
  }
}

const login = async (phone) => {
  const activityCode = vm.$Cache.get('activityCode')

  let openId = await payUtils.getOpenId();
  const response = await customerApi.login(phone, openId, invitationCode.value, activityCode)
  const customer = response.customer
  customer.token = response.tokenHead + response.token

  vm.$Cache.put('userInfo', customer)
  vm.$Cache.put('token', response.token)

  // 会员中心降级时登录照常成功，但积分/卡期不可信：
  // 记下同步态，首页与「我的」据此显示「同步中」并打码数字，而不是显示 0 分或「未开通」。
  if (response.memberSync === 'degraded') {
    setMemberSyncState(readMemberSummaryCache() ? MEMBER_SYNC.STALE : MEMBER_SYNC.UNKNOWN)
  } else {
    setMemberSyncState(MEMBER_SYNC.LIVE)
  }

  cookie.saveAuth(customer)
  cookie.updProjectList()
  vm.$Cache.remove('login')
  vm.$Cache.remove('activityCode')
  // 邀请码已经随本次登录提交给后端，清掉避免以后再次登录时重复归因
  clearSharedInvitationCode()

  // 扫码进入会员页 → 未登录跳到登录 → 登录成功后立即兑换会员码，
  // 返回会员页时 onShow 会重新拉取，直接看到新卡期。
  const pendingGift = takePendingGift()
  if (pendingGift) {
    try {
      const res = await claimGiftCode(pendingGift)
      const days = res && res.days
      uni.showToast({
        title: res && res.replayed ? t('这个会员码已兑换过') : days ? t('已领取 ') + days + t(' 天会员') : t('会员码已领取'),
        icon: 'none'
      })
    } catch (e) {
      uni.showToast({
        title: (e && (e.msg || e.message)) || t('会员码领取失败，请稍后重试'),
        icon: 'none'
      })
    }
  }

  const pages = getCurrentPages();  // 获取当前页面栈
  if (pages.length > 1) {
    uni.navigateBack({
      delta: 1,
      animationType: 'pop-out',
      animationDuration: 200
    });
  } else {
    // 跳转到主页
    uni.switchTab({
      url: '/pages/index/index'
    })
  }
}
// 处理协议同意状态变化
const onAgreementChange = (e) => {
  state.isAgreed = e.detail.value.length > 0;
};

// 打开协议页面
const openAgreement = () => {
 uni.showLoading({
 	title: t('加载中'),
 	mask: true,
 })
 uni.downloadFile({
 	url: 'https://fullytherapy.oss-cn-hangzhou.aliyuncs.com/fully/file/miniFile/FullAgreement.pdf',
 	success: function(res) {
 		uni.hideLoading()
 		var filePath = res.tempFilePath;
 		uni.openDocument({
 			filePath: filePath,
 			showMenu: true,
 			success: function(res) {
 				console.log('打开文档成功');
 			}
 		});
 	}
 });
};

// 打开隐私政策页面
const openPrivacy = () => {
  uni.showLoading({
  			title: t('加载中'),
  			mask: true,
  		})
  		uni.downloadFile({
  			url: 'https://fullytherapy.oss-cn-hangzhou.aliyuncs.com/fully/file/miniFile/FullPolicy.pdf',
  			success: function(res) {
  				uni.hideLoading()
  				var filePath = res.tempFilePath;
  				uni.openDocument({
  					filePath: filePath,
  					showMenu: true,
  					success: function(res) {
  						console.log('打开文档成功');
  					}
  				});
  			}
  		});
};

// 生命周期钩子
// onMounted(() => {
//   // 检查是否已登录
//   const token = uni.getStorageSync('token');
//   if (token) {
//     uni.switchTab({
//       url: '/pages/index/index'
//     });
//   }
// });
</script>

<style lang="less" scoped>
.login {
  padding: 80rpx 40rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  height: 100vh;
  box-sizing: border-box;


  .logo {
    margin-bottom: 120rpx;
    text-align: center;
  }

  .logo image {
    width: 160rpx;
    height: 160rpx;
    margin-bottom: 30rpx;
  }

  .app-name {
    font-size: 36rpx;
    font-weight: bold;
    color: #333;
  }

  .login-form {
    width: 100%;
    margin-bottom: 80rpx;
  }

  .wx-login-btn {
    padding: 24upx;
    image {
      width: 40rpx;
      height: 40rpx;
      margin-right: 20rpx;
    }
  }

  .or-line {
    display: flex;
    align-items: center;
    margin-bottom: 40rpx;
  }

  .line {
    flex: 1;
    height: 1rpx;
    background-color: #eee;
  }

  .or-line text {
    padding: 0 20rpx;
    color: #999;
    font-size: 28rpx;
  }

  .phone-login-btn {
    background-color: white;
    color: #584219;
    height: 90rpx;
    line-height: 90rpx;
    border-radius: 45rpx;
    font-size: 32rpx;
    border: 2rpx solid #584219;
  }

  .agreement {
    position: fixed;
    bottom: 60rpx;
    left: 40rpx;
    right: 40rpx;
    font-size: 24rpx;
    color: #999;
    text-align: center;
  }

  .link {
    color: #584219;
    text-decoration: underline;
  }

  .btn-con {
    border-top: 1px solid #0000001a;
    display: flex;flex-direction: row;justify-content: space-between;
    text-align: center;

    view + view {
      border-left: 1px solid #0000001a;
    }
    button {
      font-size: 30rpx;
      font-weight: 600;
      background-color: transparent!important;
      border: 0;
      color: #333;
      padding-top: 30rpx;
      padding-bottom: 30rpx;
    }
  }
  .popup-title {
    font-size: 30rpx;
    font-weight: 600;
    margin: 44rpx 0 32rpx;
    text-align: center;
  }
  .popup-content {
    font-size: 28rpx;
    color: #666;
    margin-bottom: 64rpx;
    text-align: center;
  }
}
</style>
