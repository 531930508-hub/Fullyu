import React, { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { prepareProductImage } from '../lib/image';
import { Segmented, Spinner } from '../components/ui';
import { BUSINESS_LINE_OPTIONS } from '../lib/employeeMeta';
import type { EmployeeBusinessLine, OnboardInfo, OnboardPhoto } from '../lib/types';

const UNIFORM_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
const SHOE_SIZES = ['34', '35', '36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46', '47'];

const EMPTY_FORM = {
  realName: '',
  nickname: '',
  nicknameEn: '',
  phone: '',
  gender: 0 as 0 | 1 | 2,
  birthday: '',
  idNumber: '',
  bankAccount: '',
  uniformSize: '',
  shoeSize: '',
  businessLine: '' as '' | EmployeeBusinessLine,
  residenceType: '' as '' | 'dorm' | 'self',
  address: '',
  consent: false
};

/**
 * 合作信息自助登记（公开页）。
 *
 * 链接本身就是凭证：只认邀请手机号，提交后进入待审核，不在这里暴露任何合作者资料。
 * 图片在手机上压到长边 1600px 再上传，避免 4–8MB 的原图把 6MB 请求体撑爆。
 */
export function OnboardPage() {
  const { token = '' } = useParams();
  const [info, setInfo] = useState<OnboardInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [photos, setPhotos] = useState<{ idFront?: OnboardPhoto; idBack?: OnboardPhoto }>({});
  const [previews, setPreviews] = useState<{ idFront?: string; idBack?: string }>({});
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let alive = true;
    api
      .onboardInfo(token)
      .then((result) => alive && setInfo(result))
      .catch((err) => alive && setLoadError(err instanceof ApiError ? err.message : '链接读取失败，请稍后重试'));
    return () => {
      alive = false;
    };
  }, [token]);

  const maxBirthday = useMemo(() => {
    const now = new Date();
    const year = now.getFullYear() - 16;
    return `${year}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }, []);

  const patch = (next: Partial<typeof EMPTY_FORM>) => setForm((current) => ({ ...current, ...next }));

  const pickPhoto = async (kind: 'idFront' | 'idBack', file: File | null) => {
    if (!file) return;
    setPhotoError(null);
    try {
      const prepared = await prepareProductImage(file, { maxEdge: 1600, quality: 0.8 });
      setPhotos((current) => ({ ...current, [kind]: { base64: prepared.base64, contentType: prepared.contentType } }));
      setPreviews((current) => ({ ...current, [kind]: prepared.preview }));
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : '图片处理失败，请换一张');
    }
  };

  const submit = async () => {
    setError(null);
    if (!form.realName.trim()) return setError('请填写真实姓名');
    if (!/^[\u4e00-\u9fa5]{2}$/.test(form.nickname)) return setError('花名必须是两个汉字');
    if (!/^[A-Za-z][A-Za-z .'-]{0,29}$/.test(form.nicknameEn.trim())) return setError('花名英文需以字母开头');
    if (!/^1[3-9]\d{9}$/.test(form.phone)) return setError('请填写 11 位手机号');
    if (form.gender !== 1 && form.gender !== 2) return setError('请选择性别');
    if (!form.birthday) return setError('请填写生日');
    if (form.idNumber.trim().length !== 18) return setError('请填写 18 位身份证号');
    if (!/^\d{16,19}$/.test(form.bankAccount.replace(/\s+/g, ''))) return setError('银行卡号应为 16–19 位数字');
    if (!form.uniformSize) return setError('请选择衣服尺码');
    if (!form.shoeSize) return setError('请选择鞋码');
    if (!form.businessLine) return setError('请选择所属业务');
    if (form.residenceType !== 'dorm' && form.residenceType !== 'self') return setError('请选择住宿方式');
    if (form.residenceType === 'self') {
      if (!form.address.trim()) return setError('请填写常住地址');
      if (form.address.trim().length > 120) return setError('常住地址最多 120 个字');
    }
    if (!photos.idFront) return setError('请上传身份证正面');
    if (!photos.idBack) return setError('请上传身份证反面');
    if (!form.consent) return setError('请先同意个人信息采集说明');

    setBusy(true);
    try {
      await api.onboardSubmit(token, {
        realName: form.realName.trim(),
        nickname: form.nickname.trim(),
        nicknameEn: form.nicknameEn.trim(),
        phone: form.phone,
        gender: form.gender as 1 | 2,
        birthday: form.birthday,
        idNumber: form.idNumber.trim().toUpperCase(),
        bankAccount: form.bankAccount.replace(/\s+/g, ''),
        uniformSize: form.uniformSize,
        shoeSize: form.shoeSize,
        residenceType: form.residenceType as 'dorm' | 'self',
        address: form.residenceType === 'dorm' ? '' : form.address.trim(),
        businessLine: form.businessLine as EmployeeBusinessLine,
        idFront: photos.idFront,
        idBack: photos.idBack,
        consent: true
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '提交失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ minHeight: '100dvh', background: '#f6f3ee', padding: '24px 16px 48px' }}>
      <div style={{ maxWidth: 560, margin: '0 auto' }}>
        <header style={{ marginBottom: 16 }}>
          <div className="tiny muted">Full愈 · 时叙</div>
          <h1 style={{ margin: '6px 0', fontSize: 24 }}>合作信息登记</h1>
          <p className="muted small" style={{ margin: 0 }}>
            请本人如实填写。提交后由店长审核，审核通过后正式开始合作。
          </p>
        </header>

        {loadError ? (
          <div className="panel" style={{ padding: 20 }}>
            <p style={{ marginTop: 0 }}>{loadError}</p>
            <p className="muted small" style={{ marginBottom: 0 }}>
              链接可能已过期、已使用或已作废，请联系店长重新发送。
            </p>
          </div>
        ) : !info ? (
          <Spinner label="正在读取邀请" />
        ) : done ? (
          <div className="panel" style={{ padding: 24 }}>
            <h2 style={{ marginTop: 0, fontSize: 20 }}>已提交，等待审核</h2>
            <p className="small">
              资料已交给店长审核；审核通过后会通知你排班与到店确认的方式。
              如果填错了，请联系店长重新发一条邀请。
            </p>
          </div>
        ) : (
          <div className="panel" style={{ padding: 20 }}>
            <div className="notice" style={{ marginTop: 0 }}>
              <span>
                邀请手机号 <strong>{info.phoneMasked}</strong>；门店：
                {info.stores.map((store) => store.short || store.name).join('、')}
              </span>
            </div>

            <div className="form-grid">
              <label className="field">
                <span className="field-label">真实姓名</span>
                <input
                  value={form.realName}
                  maxLength={30}
                  onChange={(event) => patch({ realName: event.target.value })}
                  placeholder="与身份证一致"
                />
              </label>
              <label className="field">
                <span className="field-label">花名（两个汉字）</span>
                <input
                  value={form.nickname}
                  maxLength={2}
                  onChange={(event) => patch({ nickname: event.target.value })}
                  placeholder="例如：小满"
                />
              </label>
              <label className="field">
                <span className="field-label">花名英文</span>
                <input
                  value={form.nicknameEn}
                  maxLength={30}
                  onChange={(event) => patch({ nicknameEn: event.target.value })}
                  placeholder="例如：Manman"
                />
              </label>
              <label className="field">
                <span className="field-label">手机号</span>
                <input
                  value={form.phone}
                  maxLength={11}
                  inputMode="numeric"
                  onChange={(event) => patch({ phone: event.target.value.replace(/\D/g, '') })}
                  placeholder="收到邀请的号码"
                />
              </label>
              <div className="field">
                <span className="field-label">性别</span>
                <Segmented
                  value={String(form.gender)}
                  onChange={(next) => patch({ gender: Number(next) as 0 | 1 | 2 })}
                  options={[
                    { value: '1', label: '男' },
                    { value: '2', label: '女' }
                  ]}
                  ariaLabel="性别"
                />
              </div>
              <label className="field">
                <span className="field-label">生日</span>
                <input
                  type="date"
                  value={form.birthday}
                  max={maxBirthday}
                  onChange={(event) => patch({ birthday: event.target.value })}
                />
              </label>
              <label className="field">
                <span className="field-label">身份证号</span>
                <input
                  value={form.idNumber}
                  maxLength={18}
                  onChange={(event) => patch({ idNumber: event.target.value.toUpperCase() })}
                  placeholder="18 位，生日需与上方一致"
                />
              </label>
              <label className="field">
                <span className="field-label">银行卡号</span>
                <input
                  value={form.bankAccount}
                  maxLength={23}
                  inputMode="numeric"
                  onChange={(event) => patch({ bankAccount: event.target.value.replace(/[^\d\s]/g, '') })}
                  placeholder="16–19 位数字"
                />
              </label>
              <label className="field">
                <span className="field-label">衣服尺码</span>
                <select value={form.uniformSize} onChange={(event) => patch({ uniformSize: event.target.value })}>
                  <option value="">请选择</option>
                  {UNIFORM_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">鞋码</span>
                <select value={form.shoeSize} onChange={(event) => patch({ shoeSize: event.target.value })}>
                  <option value="">请选择</option>
                  {SHOE_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">所属业务</span>
                <select
                  value={form.businessLine}
                  onChange={(event) => patch({ businessLine: event.target.value as '' | EmployeeBusinessLine })}
                >
                  <option value="">请选择</option>
                  {BUSINESS_LINE_OPTIONS.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="field">
                <span className="field-label">住宿方式</span>
                <Segmented
                  value={form.residenceType}
                  onChange={(next) => patch({ residenceType: next as '' | 'dorm' | 'self' })}
                  options={[
                    { value: 'dorm', label: '住宿舍' },
                    { value: 'self', label: '自己填住址' }
                  ]}
                  ariaLabel="住宿方式"
                />
              </div>
              {form.residenceType === 'self' ? (
                <label className="field">
                  <span className="field-label">常住地址</span>
                  <input
                    value={form.address}
                    maxLength={120}
                    onChange={(event) => patch({ address: event.target.value })}
                    placeholder="请填写详细住址"
                  />
                </label>
              ) : null}
            </div>

            <h3 style={{ fontSize: 16, margin: '18px 0 8px' }}>身份证照片</h3>
            <p className="muted small" style={{ marginTop: 0 }}>
              只用于身份核验，文件存私有目录，仅审核人员可查看。
            </p>
            <div className="flex" style={{ gap: 12, flexWrap: 'wrap' }}>
              <PhotoPicker
                label="身份证正面"
                preview={previews.idFront}
                onPick={(file) => pickPhoto('idFront', file)}
              />
              <PhotoPicker
                label="身份证反面"
                preview={previews.idBack}
                onPick={(file) => pickPhoto('idBack', file)}
              />
            </div>
            {photoError ? <p className="field-error">{photoError}</p> : null}

            <label className="perm-check" style={{ marginTop: 16, alignItems: 'flex-start' }}>
              <input
                type="checkbox"
                checked={form.consent}
                onChange={(event) => patch({ consent: event.target.checked })}
              />
              <span className="small">
                我同意 Full愈 为合作登记、实名核验、排班与服务费结算采集并使用上述个人信息（含身份证与银行卡），
                并知悉资料仅限授权人员查看。
              </span>
            </label>

            {error ? <p className="field-error" style={{ marginTop: 12 }}>{error}</p> : null}

            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', marginTop: 16 }}
              disabled={busy}
              onClick={submit}
            >
              {busy ? '提交中…' : '提交合作资料'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function PhotoPicker({
  label,
  preview,
  onPick
}: {
  label: string;
  preview?: string;
  onPick: (file: File | null) => void;
}) {
  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    onPick(event.target.files?.[0] || null);
    event.target.value = '';
  };

  return (
    <div
      className="field"
      style={{
        border: '1px dashed #c9c1b6',
        borderRadius: 10,
        padding: 10,
        width: 200,
        background: '#fff'
      }}
    >
      <span className="field-label">{label}</span>
      {preview ? (
        <img src={preview} alt={label} style={{ width: '100%', borderRadius: 8, display: 'block' }} />
      ) : (
        <span className="muted small" style={{ display: 'block', padding: '20px 0', textAlign: 'center' }}>
          支持拍照或从相册选择
        </span>
      )}
      <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
        <label className="btn btn-sm btn-outline" style={{ flex: 1, justifyContent: 'center', cursor: 'pointer' }}>
          拍照
          <input
            type="file"
            accept="image/*"
            capture="environment"
            style={{ display: 'none' }}
            onChange={handleChange}
          />
        </label>
        <label className="btn btn-sm btn-outline" style={{ flex: 1, justifyContent: 'center', cursor: 'pointer' }}>
          从相册选择
          <input type="file" accept="image/*" style={{ display: 'none' }} onChange={handleChange} />
        </label>
      </div>
    </div>
  );
}