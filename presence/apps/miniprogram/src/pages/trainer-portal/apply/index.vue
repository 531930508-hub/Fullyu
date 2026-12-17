<template>
  <view class="page">
    <PortalNav :title="tr('申请成为导师', 'Apply to teach')" :sub="tr('资料越完整，审核越快', 'The fuller your profile, the faster the review')" fallback="/pages/trainer-portal/login/index" />

    <!-- 提交成功视图 -->
    <view v-if="submitted" class="container success-body">
      <view class="card success-card">
        <view class="success-icon">✓</view>
        <text class="success-title serif">{{ tr('提交成功', 'Submitted') }}</text>
        <text class="success-text">{{ tr('教务会在 3 个工作日内联系你，请保持手机畅通。', 'Our team will contact you within 3 working days.') }}</text>
        <button class="btn-primary" @tap="goLogin">{{ tr('返回登录', 'Back to sign in') }}</button>
      </view>
    </view>

    <view v-else class="container form-body">
      <!-- 对外展示资料 -->
      <view class="card">
        <text class="block-title serif">{{ tr('对外展示资料', 'Public profile') }}</text>
        <text class="block-hint">{{ tr('以下资料会展示在课程页与导师主页，学员可见。', 'These are shown on course pages and your trainer profile.') }}</text>
        <view class="field">
          <text class="field-label">{{ tr('花名（对外展示名）', 'Stage name (public)') }} *</text>
          <input v-model="form.displayName" class="field-input" maxlength="20" :placeholder="tr('请填写花名（至少 2 个字）', 'At least 2 characters')" placeholder-class="ph" />
          <text class="field-hint">{{ tr('课程页与导师主页只展示花名，不会出现真实姓名', 'Only your stage name is shown publicly; your real name stays private.') }}</text>
        </view>
        <view class="field">
          <text class="field-label">{{ tr('所在城市', 'City') }}</text>
          <input v-model="form.city" class="field-input" maxlength="40" :placeholder="tr('例如：上海', 'e.g. Shanghai')" placeholder-class="ph" />
        </view>
        <view class="field">
          <text class="field-label">{{ tr('从业年限', 'Years of experience') }}</text>
          <input v-model="yearsInput" class="field-input latin" type="number" maxlength="2" :placeholder="tr('填写数字', 'Numbers only')" placeholder-class="ph" />
        </view>
        <view class="field">
          <text class="field-label">{{ tr('一句话介绍', 'One-line intro') }}</text>
          <input v-model="form.headline" class="field-input" maxlength="60" :placeholder="tr('例如：10 年阴瑜伽与呼吸练习', 'e.g. 10 years of yin yoga and breathwork')" placeholder-class="ph" />
        </view>
      </view>

      <view class="card">
        <text class="block-title serif">{{ tr('擅长方向', 'Specialties') }}</text>
        <view class="chip-wrap">
          <view v-for="(s, i) in form.specialties" :key="s + i" class="chip chip-olive" @tap="removeFrom(form.specialties, i)">
            <text>{{ s }}</text><text class="chip-x">×</text>
          </view>
        </view>
        <view class="field-input-wrap">
          <input v-model="specialtyInput" class="field-input grow no-bg" maxlength="60" :placeholder="tr('输入后点添加', 'Type, then add')" placeholder-class="ph" @confirm="addSpecialty" />
          <button class="mini-btn" @tap="addSpecialty">{{ tr('添加', 'Add') }}</button>
        </view>
      </view>

      <view class="card">
        <text class="block-title serif">{{ tr('个人介绍', 'About you') }}</text>
        <textarea v-model="form.intro" class="field-textarea" maxlength="1000" :placeholder="tr('教学经历、师承、擅长的课程类型…', 'Teaching history, training, class types…')" placeholder-class="ph" />
        <text class="counter latin">{{ form.intro.length }} / 600</text>
        <view class="field">
          <text class="field-label">{{ tr('资质证书', 'Certificates') }}</text>
          <view class="chip-wrap">
            <view v-for="(c, i) in form.certificates" :key="c + i" class="chip chip-apricot" @tap="removeFrom(form.certificates, i)">
              <text>{{ c }}</text><text class="chip-x">×</text>
            </view>
          </view>
          <view class="field-input-wrap">
            <input v-model="certInput" class="field-input grow no-bg" maxlength="60" :placeholder="tr('证书名称', 'Certificate name')" placeholder-class="ph" @confirm="addCert" />
            <button class="mini-btn" @tap="addCert">{{ tr('添加', 'Add') }}</button>
          </view>
        </view>
      </view>

      <view class="card">
        <text class="block-title serif">{{ tr('作品 / 证明', 'Work samples') }}</text>
        <text class="block-hint">{{ tr('可选，最多 3 张，照片或证书截图。', 'Optional, up to 3 images.') }}</text>
        <view class="portfolio-grid">
          <view v-for="(p, i) in form.portfolio" :key="i" class="portfolio-item">
            <image :src="p.image" mode="aspectFill" class="portfolio-img" />
            <button class="portfolio-del" @tap="form.portfolio.splice(i, 1)">×</button>
          </view>
          <button v-if="form.portfolio.length < 3" class="portfolio-add" @tap="addPortfolio">
            <text class="plus">＋</text>
            <text class="add-label">{{ tr('上传', 'Upload') }}</text>
          </button>
        </view>
      </view>

      <view class="card">
        <text class="block-title serif">{{ tr('为什么想加入 Full愈', 'Why Full愈') }}</text>
        <textarea v-model="form.motivation" class="field-textarea small" maxlength="600" :placeholder="tr('想和什么样的学员一起练习？', 'Who do you want to practise with?')" placeholder-class="ph" />
      </view>

      <view class="card">
        <text class="block-title serif">{{ tr('登录账号', 'Sign-in account') }}</text>
        <view class="field">
          <text class="field-label">{{ tr('手机号', 'Phone') }} *</text>
          <input v-model="form.phone" class="field-input latin" type="number" maxlength="11" :placeholder="tr('请填写正确的 11 位手机号', '11-digit mobile number')" placeholder-class="ph" />
          <text class="field-hint">{{ tr('仅用于登录导师门户与教务联系，不对外展示', 'Only used to sign in and for our team to reach you; never shown publicly.') }}</text>
        </view>
      </view>

      <!-- 结算信息：仅教务可见 -->
      <view class="card">
        <view class="block-title-row">
          <text class="block-title serif">{{ tr('结算信息', 'Settlement details') }}</text>
          <text class="private-badge">{{ tr('仅教务可见', 'Staff only') }}</text>
        </view>
        <text class="privacy-note">{{ tr('以下信息仅用于与合作导师的费用结算，不会出现在课程页、导师主页或任何对外渠道。', 'Used only for settlement with you. Never shown in course pages, your profile or any public channel.') }}</text>

        <view class="field">
          <text class="field-label">{{ tr('真实姓名', 'Real name') }} *</text>
          <input v-model="settlement.realName" class="field-input" maxlength="40" :placeholder="tr('请填写真实姓名', 'Your legal name')" placeholder-class="ph" />
        </view>

        <view class="field">
          <text class="field-label">{{ tr('证件类型', 'ID type') }} *</text>
          <view class="seg">
            <view
              v-for="opt in idTypeOptions"
              :key="opt.value"
              class="seg-item"
              :class="{ active: settlement.idType === opt.value }"
              @tap="settlement.idType = opt.value"
            >
              <text>{{ tr(opt.label, opt.enLabel) }}</text>
            </view>
          </view>
        </view>

        <view class="field">
          <text class="field-label">{{ tr('证件号', 'ID number') }} *</text>
          <input v-model="settlement.idNo" class="field-input latin" :maxlength="18" :placeholder="idNoPlaceholder" placeholder-class="ph" @input="onIdNoInput" />
        </view>

        <view class="field">
          <text class="field-label">{{ tr('开户银行', 'Bank name') }} *</text>
          <input v-model="settlement.bankName" class="field-input" maxlength="60" :placeholder="tr('请填写开户银行（建议写到分行/支行）', 'e.g. bank and branch')" placeholder-class="ph" />
        </view>

        <view class="field">
          <view class="field-label-row">
            <text class="field-label">{{ tr('户名', 'Account holder') }} *</text>
            <text class="same-name" @tap="fillAccountName">{{ tr('与真实姓名一致', 'Same as real name') }}</text>
          </view>
          <input v-model="settlement.accountName" class="field-input" maxlength="40" :placeholder="tr('请填写户名', 'Name on the account')" placeholder-class="ph" />
          <text class="field-hint">{{ tr('须为本人账户，与真实姓名一致', 'Must be your own account, matching your real name.') }}</text>
        </view>

        <view class="field">
          <text class="field-label">{{ tr('银行卡号 / 账号', 'Bank card / account no.') }} *</text>
          <input v-model="accountNoInput" class="field-input latin" type="number" maxlength="27" :placeholder="tr('请填写正确的银行卡号（8–23 位数字）', '8–23 digits')" placeholder-class="ph" @input="onAccountNoInput" />
        </view>
      </view>

      <view v-if="error" class="error-box">{{ error }}</view>
      <button class="btn-primary" :class="{ 'btn-disabled': submitting }" :disabled="submitting" @tap="submit">
        {{ submitting ? tr('提交中…', 'Submitting…') : tr('提交申请', 'Submit application') }}
      </button>
      <text class="footnote">{{ tr('提交后由教务联系你，通常 3 个工作日内答复。', 'Our team will contact you, usually within 3 working days.') }}</text>
      <text class="footnote">{{ tr('结算信息加密保存，仅在结算时使用。', 'Settlement details are stored securely and used only for payouts.') }}</text>
      <view class="safe-area-bottom"></view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { TRAINER_ID_TYPE_OPTIONS, isValidBankAccountNo, isValidTrainerIdNo, normalizeBankAccountNo } from '@fullyu/shared'
import { tr } from '@/locale'
import { portalApply } from '@/api/trainer-portal'
import { compressImageToDataUrl } from '@/utils/image'
import PortalNav from '@/components/PortalNav.vue'

interface PortfolioItem {
  title: string
  image: string
  desc?: string
}

const form = reactive({
  displayName: '',
  phone: '',
  city: '',
  headline: '',
  specialties: [] as string[],
  intro: '',
  certificates: [] as string[],
  portfolio: [] as PortfolioItem[],
  motivation: '',
})

/** 结算信息：仅教务可见，随申请 JSON 一起提交，审核通过后落到导师档案 */
const settlement = reactive({
  realName: '',
  idType: 'ID_CARD' as (typeof TRAINER_ID_TYPE_OPTIONS)[number]['value'],
  idNo: '',
  bankName: '',
  accountName: '',
})

const accountNoInput = ref('')
const idTypeOptions = TRAINER_ID_TYPE_OPTIONS

const idNoPlaceholder = computed(() => {
  if (settlement.idType === 'PASSPORT') return tr('例如：E12345678', 'e.g. E12345678')
  if (settlement.idType === 'RESIDENCE_PERMIT') return tr('18 位港澳台居住证号', '18-digit residence permit no.')
  return tr('18 位身份证号', '18-digit ID number')
})

function onIdNoInput(e: any) {
  settlement.idNo = String(e.detail.value || '').toUpperCase().slice(0, 18)
}

/** 卡号输入按 4 位分组展示，提交前统一去空格 */
function onAccountNoInput(e: any) {
  const digits = String(e.detail.value || '').replace(/\D/g, '').slice(0, 23)
  accountNoInput.value = digits.replace(/(\d{4})(?=\d)/g, '$1 ')
}

function fillAccountName() {
  settlement.accountName = settlement.realName.trim()
}

const specialtyInput = ref('')
const certInput = ref('')
const yearsInput = ref('')
const submitting = ref(false)
const submitted = ref(false)
const error = ref('')

function addSpecialty() {
  const v = specialtyInput.value.trim()
  if (!v || form.specialties.includes(v)) return
  form.specialties.push(v)
  specialtyInput.value = ''
}

function addCert() {
  const v = certInput.value.trim()
  if (!v || form.certificates.includes(v)) return
  form.certificates.push(v)
  certInput.value = ''
}

function removeFrom(list: string[], index: number) {
  list.splice(index, 1)
}

const pickingPortfolio = ref(false)

/**
 * 申请页是公开页，申请人还没有导师令牌，不能走 /trainer-portal/upload（会 401 被踢回登录页）。
 * 与会员头像一致：本地压缩成 data URL 随申请表提交，审核通过后再进导师作品集。
 */
async function addPortfolio() {
  if (pickingPortfolio.value) return
  pickingPortfolio.value = true
  try {
    const picked = await new Promise<string | null>((resolve) => {
      uni.chooseImage({
        count: 1,
        sizeType: ['compressed'],
        sourceType: ['album', 'camera'],
        success: (res) => resolve((res.tempFilePaths as string[])[0] || null),
        fail: () => resolve(null),
      })
    })
    if (!picked) return
    const image = await compressImageToDataUrl(picked)
    form.portfolio.push({ title: `作品 ${form.portfolio.length + 1}`, image })
  } catch (e: any) {
    uni.showToast({
      title: e?.message || tr('图片读取失败，请重新选择', 'Could not read the image. Please choose another one.'),
      icon: 'none',
    })
  } finally {
    pickingPortfolio.value = false
  }
}

function goLogin() {
  uni.reLaunch({ url: '/pages/trainer-portal/login/index' })
}

async function submit() {
  if (submitting.value) return
  error.value = ''
  // 只做「提交前一眼能看出」的校验；格式规则以后端为准，错误直接展示
  if (form.displayName.trim().length < 2) {
    error.value = tr('请填写花名（至少 2 个字）', 'Please enter a stage name (at least 2 characters)')
    return
  }
  if (!/^1\d{10}$/.test(form.phone.trim())) {
    error.value = tr('请填写正确的手机号', 'Please enter a valid phone number')
    return
  }
  if (settlement.realName.trim().length < 2) {
    error.value = tr('请填写结算真实姓名', 'Please enter your real name for settlement')
    return
  }
  if (!isValidTrainerIdNo(settlement.idType, settlement.idNo)) {
    error.value = tr('请填写正确的证件号', 'Please enter a valid ID number')
    return
  }
  if (settlement.bankName.trim().length < 2) {
    error.value = tr('请填写开户银行', 'Please enter the bank name')
    return
  }
  if (settlement.accountName.trim().length < 2) {
    error.value = tr('请填写银行户名', 'Please enter the account holder name')
    return
  }
  const accountNo = normalizeBankAccountNo(accountNoInput.value)
  if (!isValidBankAccountNo(accountNo)) {
    error.value = tr('请填写正确的银行卡号（8–23 位数字）', 'Please enter a valid bank card number (8–23 digits)')
    return
  }
  submitting.value = true
  try {
    const years = Number(yearsInput.value)
    await portalApply({
      displayName: form.displayName.trim(),
      phone: form.phone.trim(),
      city: form.city,
      headline: form.headline,
      specialties: form.specialties,
      intro: form.intro,
      experienceYears: Number.isFinite(years) && years >= 0 ? years : 0,
      certificates: form.certificates,
      portfolio: form.portfolio,
      motivation: form.motivation,
      settlement: {
        realName: settlement.realName.trim(),
        idType: settlement.idType,
        idNo: settlement.idNo.trim().toUpperCase(),
        bankName: settlement.bankName.trim(),
        accountName: settlement.accountName.trim(),
        accountNo,
      },
    })
    submitted.value = true
    uni.pageScrollTo({ scrollTop: 0, duration: 0 })
  } catch (e: any) {
    error.value = e?.message || tr('提交失败，请重试', 'Submit failed, please retry')
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.form-body {
  padding-top: 24rpx;
}
.block-title {
  display: block;
  font-size: 32rpx;
  color: var(--c-ink);
  margin-bottom: 8rpx;
}
.block-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8rpx;
}
.block-title-row .block-title {
  margin-bottom: 0;
}
.private-badge {
  font-size: 20rpx;
  color: #8a5a17;
  background: #fbf1df;
  border-radius: 10rpx;
  padding: 4rpx 14rpx;
}
.privacy-note {
  display: block;
  font-size: 22rpx;
  color: var(--c-muted);
  line-height: 1.6;
  background: var(--c-cream);
  border-radius: 14rpx;
  padding: 16rpx 20rpx;
  margin: 12rpx 0 4rpx;
}
.block-hint {
  display: block;
  font-size: 23rpx;
  color: var(--c-muted);
  margin-bottom: 20rpx;
  line-height: 1.5;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  margin-top: 24rpx;
}
.field-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.field-label {
  font-size: 24rpx;
  color: var(--c-muted);
}
.field-hint {
  font-size: 21rpx;
  color: var(--c-muted);
  line-height: 1.5;
}
.field-input {
  height: 88rpx;
  border-radius: 18rpx;
  background: var(--c-cream);
  padding: 0 24rpx;
  font-size: 28rpx;
  color: var(--c-ink);
}
.field-input-wrap {
  display: flex;
  align-items: center;
  gap: 12rpx;
  margin-top: 16rpx;
}
.grow {
  flex: 1;
}
.no-bg {
  background: var(--c-cream);
}
.field-textarea {
  width: 100%;
  min-height: 220rpx;
  background: var(--c-cream);
  border-radius: 18rpx;
  padding: 24rpx;
  font-size: 28rpx;
  line-height: 1.7;
  color: var(--c-ink);
  margin-top: 12rpx;
}
.field-textarea.small {
  min-height: 150rpx;
}
.counter {
  display: block;
  text-align: right;
  font-size: 22rpx;
  color: var(--c-muted);
  margin-top: 8rpx;
}
.ph {
  color: #b4ab97;
}
.chip-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 12rpx;
}
.chip {
  padding: 10rpx 22rpx;
  font-size: 24rpx;
  border-radius: 24rpx;
  display: flex;
  align-items: center;
  gap: 8rpx;
}
.chip-olive {
  background: var(--c-card-2);
  color: var(--c-primary);
}
.chip-apricot {
  background: #fbf1df;
  color: #8a5a17;
}
.chip-x {
  font-size: 26rpx;
  opacity: 0.6;
}
.mini-btn {
  height: 72rpx;
  padding: 0 28rpx;
  border-radius: 18rpx;
  background: var(--c-primary);
  color: var(--c-rice);
  font-size: 24rpx;
  line-height: 72rpx;
}
.seg {
  display: flex;
  gap: 12rpx;
}
.seg-item {
  flex: 1;
  height: 76rpx;
  border-radius: 16rpx;
  background: var(--c-cream);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24rpx;
  color: var(--c-muted);
  border: 2rpx solid transparent;
}
.seg-item.active {
  background: var(--c-card-2);
  color: var(--c-primary);
  border-color: var(--c-primary);
  font-weight: 500;
}
.same-name {
  font-size: 22rpx;
  color: var(--c-primary);
  text-decoration: underline;
}
.portfolio-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 20rpx;
}
.portfolio-item {
  position: relative;
  width: 180rpx;
  height: 180rpx;
  border-radius: 20rpx;
  overflow: hidden;
}
.portfolio-img {
  width: 100%;
  height: 100%;
}
.portfolio-del {
  position: absolute;
  top: 6rpx;
  right: 6rpx;
  width: 40rpx;
  height: 40rpx;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.5);
  color: #fff;
  font-size: 26rpx;
  line-height: 40rpx;
  padding: 0;
  text-align: center;
}
.portfolio-add {
  width: 180rpx;
  height: 180rpx;
  border-radius: 20rpx;
  border: 2rpx dashed #cfc6ad;
  background: transparent;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6rpx;
  color: var(--c-muted);
}
.plus {
  font-size: 40rpx;
  line-height: 1;
}
.add-label {
  font-size: 22rpx;
}
.error-box {
  font-size: 24rpx;
  color: #b3261e;
  background: #fbeceb;
  border-radius: 16rpx;
  padding: 16rpx 20rpx;
  margin: 12rpx 0;
}
.footnote {
  display: block;
  margin-top: 20rpx;
  font-size: 22rpx;
  color: var(--c-muted);
  text-align: center;
  line-height: 1.6;
}
.success-body {
  padding-top: 120rpx;
}
.success-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 72rpx 40rpx;
  gap: 20rpx;
}
.success-icon {
  width: 108rpx;
  height: 108rpx;
  border-radius: 50%;
  background: var(--c-card-2);
  color: var(--c-primary);
  font-size: 56rpx;
  line-height: 108rpx;
  text-align: center;
}
.success-title {
  font-size: 40rpx;
  color: var(--c-ink);
}
.success-text {
  font-size: 26rpx;
  color: var(--c-muted);
  line-height: 1.7;
}
.success-card .btn-primary {
  margin-top: 24rpx;
  width: 100%;
}
</style>
