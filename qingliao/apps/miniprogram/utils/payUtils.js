import payApi from "@/api/pay";
import orderApi from "@/api/order.js";
import debounce from "./debounce";
import { t } from "./locale";

export default {
    getOpenId() {
        return new Promise((resolve, reject) => {
            uni.login({
                provider: 'weixin',
                success: function (loginRes) {
                    console.log("loginRes", loginRes);
                    let wxCode = loginRes.code;
                    let param = {
                        "wxCode": wxCode,
                    }
                    console.log(param)
                    payApi.getOpenId(param).then(res => {
                        resolve(res.openId)
                    })
                }
            });
        })
    },

    getPhone(phoneDetail, wxCode) {
        return new Promise((resolve, reject) => {
            const {encryptedData, iv, code} = phoneDetail;
            if (code != null) {
                payApi.getPhone({code}).then(res => {
                    resolve(res.phoneNumber)
                })
            } else {
                if (wxCode == null) {
                    return uni.showToast({
                        title: t('获取手机号失败'),
                        icon: 'none'
                    })
                }
                payApi.getPhone({code: wxCode, encryptedData, iv}).then(res => {
                    resolve(res.phoneNumber)
                })
            }
        })
    },

    genPayInfo(orderId, cbFunc = {}) {
        return new Promise(async (resolve, reject) => {
            debounce(async () => {
                let openId = await this.getOpenId()
				
                let {payOrderId, orderSn, payParams, payType} = await payApi.genPayInfo(orderId, openId)
							
                console.log(payParams)

                let payInfo = {orderId, ...payParams}

                let queryResultCall = async () => {
                    return await orderApi.checkPaid(orderSn)
                }

                const defaultSuccess = (res) => {
                    uni.showToast({
                        title: t('支付成功'),
                        icon: 'none',
                        duration: 3000,
                    })
                }
                const payFunc = (res) => {
                    /* global uni */
                    uni.showLoading({
                        title: t('等待支付结果'),
                        mask: false,
                    })

                    let tryCount = 0;
                    // 一次微信支付只能有一个终态：setInterval + async 回调会在查单接口
                    // 慢于 500ms 时并发发出多次查询，先后都拿到 true 就会把成功回调（跳成功页）
                    // 执行两次——2026-12-17 用户实测跳了两次预约成功页。改成串行 setTimeout：
                    // 上一次回来才发下一次，并用 settled 兜住迟到响应。
                    let settled = false;
                    let timer = null;
                    const stopPolling = () => {
                        settled = true;
                        if (timer) {
                            clearTimeout(timer)
                            timer = null
                        }
                    }
                    const poll = async () => {
                        if (settled) return
                        tryCount++
                        if (tryCount > 30) {
                            stopPolling()
                            uni.hideLoading();
                            uni.showModal({
                                showCancel: false,
                                confirmText: t('确定'),
                                title: t('提示'),
                                content: t('未获取到支付结果, 请联系客服人员'),
                                success: function (res) {
                                }
                            });
                            reject()
                            return
                        }

                        try {
                            let queryResult = await queryResultCall();
                            if (settled) return
                            if (queryResult) {
                                stopPolling()
                                uni.hideLoading();
                                resolve.call()
                                if (cbFunc.success) {
                                    cbFunc.success.call()
                                } else {
                                    defaultSuccess()
                                }
                                return
                            }
                            timer = setTimeout(poll, 500)
                        } catch (e) {
                            stopPolling()
                            uni.hideLoading();
                            uni.showModal({
                                showCancel: false,
                                confirmText: t('确定'),
                                title: t('提示'),
                                content: t('未知原因失败，找客服沟通'),
                                success: function (res) {
                                    reject.call(e)
                                }
                            });
                            reject.call(e)
                        }
                    }
                    timer = setTimeout(poll, 500)
                }

                const defaultFail = (res) => {
                    console.log(res)
                    uni.hideLoading();

                    if (res.errMsg.includes("requestPayment:fail cancel")) {
                        uni.showModal({
                            title: t('提示'),
                            showCancel: false,
                            confirmText: t('确定'),
                            content: t('取消支付'),
                            success: function (res) {
                                reject.call(res)
                            }
                        });
                    } else {
                        uni.showModal({
                            title: t('提示'),
                            showCancel: false,
                            confirmText: t('确定'),
                            content: t('支付失败'),
                            success: function (res) {
                                reject.call(res)
                            }
                        });
                    }
                }

                const defaultComplete = (res) => {
                    console.log(res)
                }

                payInfo.success = payFunc

                payInfo.fail = cbFunc.fail || defaultFail

                payInfo.complete = cbFunc.complete || defaultComplete

                uni.requestPayment({
                    ...payInfo,
                    provider: 'wxpay',
                })
            })
        })
    }
}
