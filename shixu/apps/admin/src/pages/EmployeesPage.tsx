import React, { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { useApi } from '../lib/hooks';
import { useStaffAuth } from '../lib/auth';
import { csvCell, csvLocked, dateTimeText, downloadText, todayText } from '../lib/format';
import { qrDataUrl } from '../lib/qr';
import { downloadEmployeeAgreement } from '../lib/agreement';
import { BUSINESS_LINE_OPTIONS, businessLineLabel, residenceLabel, residenceTypeLabel } from '../lib/employeeMeta';
import { Icon } from '../components/Icons';
import {
  Badge,
  Drawer,
  EmptyState,
  Field,
  InlineError,
  Modal,
  PageHead,
  Panel,
  Spinner,
  Stat,
  Switch,
  Tabs,
  useConfirm,
  useToast
} from '../components/ui';
import type {
  CreatedEmployeeInvite,
  EmployeeAccount,
  EmployeeBusinessLine,
  EmployeeDetail,
  EmployeeInvite,
  EmployeeRow,
  EmployeeStatus,
  Store
} from '../lib/types';

const STATUS_META: Record<EmployeeStatus, { label: string; tone: 'ok' | 'warn' | 'danger' | 'neutral' }> = {
  review: { label: '待审核', tone: 'warn' },
  active: { label: '合作中', tone: 'ok' },
  suspended: { label: '暂停合作', tone: 'warn' },
  left: { label: '已结束合作', tone: 'neutral' },
  rejected: { label: '已驳回', tone: 'danger' }
};

const INVITE_META: Record<EmployeeInvite['status'], { label: string; tone: 'ok' | 'warn' | 'danger' | 'neutral' }> = {
  pending: { label: '待填写', tone: 'warn' },
  used: { label: '已提交', tone: 'ok' },
  expired: { label: '已过期', tone: 'neutral' },
  revoked: { label: '已作废', tone: 'danger' }
};

type StatusFilter = 'all' | 'review' | 'active' | 'suspended' | 'left';

type EmployeeEditBody = {
  realName?: string;
  nickname?: string;
  nicknameEn?: string;
  phone?: string;
  gender?: 1 | 2;
  birthday?: string;
  idNumber?: string;
  bankAccount?: string;
  uniformSize?: string;
  shoeSize?: string;
  residenceType?: 'dorm' | 'self';
  address?: string;
  businessLine?: EmployeeBusinessLine;
  storeIds?: string[];
};

const UNIFORM_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
const SHOE_SIZES = ['34', '35', '36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46', '47'];

export function EmployeesPage() {
  const { can } = useStaffAuth();
  const notify = useToast();
  const confirm = useConfirm();
  const canEdit = can('hr:edit');
  const canSensitive = can('hr:sensitive');

  const [status, setStatus] = useState<StatusFilter>('all');
  const [storeId, setStoreId] = useState('');
  const [keywordDraft, setKeywordDraft] = useState('');
  const [keyword, setKeyword] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [agreementBusyId, setAgreementBusyId] = useState<string | null>(null);

  const storesQ = useApi(() => api.customerStores(), []);
  const query = useApi(
    () =>
      api.adminEmployees({
        status: status === 'all' ? undefined : status,
        storeId: storeId || undefined,
        keyword: keyword || undefined
      }),
    [status, storeId, keyword]
  );

  if (query.loading && !query.data) return <Spinner label="正在读取合作者名册" />;
  if (query.error && !query.data) return <InlineError message={query.error} />;
  const data = query.data;
  if (!data) return null;

  const downloadAgreement = async (row: EmployeeRow) => {
    if (!row.sensitive.idNumber.trim()) {
      notify('缺少身份证号，请先在「编辑资料」中补全', 'danger');
      return;
    }
    setAgreementBusyId(row.id);
    try {
      await downloadEmployeeAgreement({
        realName: row.realName,
        idNumber: row.sensitive.idNumber,
        phone: row.phone,
        address: row.address,
        residenceType: row.residenceType
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : '协议生成失败，请稍后重试', 'danger');
    } finally {
      setAgreementBusyId(null);
    }
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const result = await api.adminEmployeesExport({
        status: status === 'all' ? undefined : status,
        storeId: storeId || undefined,
        keyword: keyword || undefined
      });
      const header = [
        '姓名', '花名', '花名英文', '手机号', '性别', '生日', '工服尺码', '鞋码', '所属业务', '住宿方式', '常住地址', '合作门店',
        '登录账号', '账号状态', '合作状态', '加入日期', '结束日期', '暂停原因', '结束原因',
        '身份证号', '银行卡号', '登记时间'
      ];
      const lines = [header.map(csvCell).join(',')];
      for (const row of result.rows) {
        lines.push(
          [
            csvCell(row.realName),
            csvCell(row.nickname),
            csvCell(row.nicknameEn),
            csvLocked(row.phone),
            csvCell(row.gender === 1 ? '男' : row.gender === 2 ? '女' : ''),
            csvCell(row.birthday || ''),
            csvCell(row.uniformSize),
            csvCell(row.shoeSize),
            csvCell(businessLineLabel(row.businessLine)),
            csvCell(residenceTypeLabel(row.residenceType)),
            csvCell(row.residenceType === 'dorm' ? '公司宿舍' : row.address),
            csvCell(row.stores.map((store) => store.name).join('、')),
            csvCell(row.account?.username || ''),
            csvCell(row.account ? (row.account.active ? '启用' : '已停用') : '未绑定'),
            csvCell(STATUS_META[row.status].label),
            csvCell(row.hireDate || ''),
            csvCell(row.leaveDate || ''),
            csvCell(row.suspendReason),
            csvCell(row.leaveReason),
            csvLocked(row.sensitive.idNumber),
            csvLocked(row.sensitive.bankAccount),
            csvCell(dateTimeText(row.createdAt))
          ].join(',')
        );
      }
      downloadText(`时叙合作者名册_${todayText().replace(/-/g, '')}.csv`, lines.join('\n'));
      notify(`已导出 ${result.rows.length} 位合作者`);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : '导出失败，请稍后重试', 'danger');
    } finally {
      setExporting(false);
    }
  };

  const remove = async (row: EmployeeRow) => {
    const ok = await confirm({
      title: '驳回并删除这份合作资料？',
      message: `${row.displayName} 的资料与证件照会一起删除，之后需要重新发邀请。已审核通过的合作者不能删除，请改为结束合作。`,
      confirmText: '删除',
      tone: 'danger'
    });
    if (!ok) return;
    try {
      await api.adminRemoveEmployee(row.id);
      notify('合作资料已删除');
      await query.reload({ silent: true });
    } catch (err) {
      notify(err instanceof ApiError ? err.message : '删除失败，请稍后重试', 'danger');
    }
  };

  const tabs: Array<{ value: StatusFilter; label: string; count?: number }> = [
    { value: 'all', label: '全部', count: data.summary.total },
    { value: 'review', label: '待审核', count: data.summary.review },
    { value: 'active', label: '合作中', count: data.summary.active },
    { value: 'suspended', label: '暂停合作', count: data.summary.suspended },
    { value: 'left', label: '已结束', count: data.summary.left }
  ];

  return (
    <>
      <PageHead
        eyebrow="品牌总部 · 组织"
        title="合作者管理"
        description="合作者是排班、工时与结算的主数据；登录账号只负责登录，可以一对一绑定。只有「合作中」的合作者参与排班与到店确认。"
        meta={<span>{data.summary.total} 位合作者 · 合作中 {data.summary.active} 人</span>}
        actions={
          <>
            <button type="button" className="btn btn-sm" disabled={exporting} onClick={exportCsv}>
              <Icon name="download" size={14} /> {exporting ? '导出中…' : '导出 Excel'}
            </button>
            {canEdit ? (
              <button type="button" className="btn btn-sm btn-primary" onClick={() => setInviteOpen(true)}>
                <Icon name="qr" size={14} /> 生成合作邀请
              </button>
            ) : null}
          </>
        }
      />

      <div className="stat-grid">
        <Stat label="合作中" value={data.summary.active} hint="可排班、可到店确认" icon="users" />
        <Stat
          label="待审核"
          value={data.summary.review}
          hint="手机提交后等待审核"
          tone={data.summary.review ? 'soft' : 'plain'}
          icon="alert"
        />
        <Stat
          label="暂停合作"
          value={data.summary.suspended}
          hint="不参与排班；账号仍可登录"
          tone={data.summary.suspended ? 'soft' : 'plain'}
          icon="clock"
        />
        <Stat label="已结束合作" value={data.summary.left} hint="不可恢复，需重新发起合作邀请" icon="list" />
      </div>

      <Panel
        title="合作者名册"
        description="手机号、身份证号、银行卡号为明文；导出名册与查看证件照会写操作日志。"
        flush
      >
        <div className="row-gap" style={{ padding: '0 16px 12px', flexWrap: 'wrap' }}>
          <Tabs value={status} options={tabs} onChange={setStatus} />
          <select value={storeId} onChange={(event) => setStoreId(event.target.value)} aria-label="门店">
            <option value="">全部门店</option>
            {(storesQ.data?.stores || []).map((store) => (
              <option key={store.id} value={store.id}>
                {store.name}
              </option>
            ))}
          </select>
          <input
            value={keywordDraft}
            placeholder="姓名 / 花名 / 手机号"
            maxLength={30}
            onChange={(event) => setKeywordDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') setKeyword(keywordDraft.trim());
            }}
            aria-label="搜索合作者"
          />
          <button type="button" className="btn btn-sm" onClick={() => setKeyword(keywordDraft.trim())}>
            <Icon name="search" size={14} /> 搜索
          </button>
          {keyword ? (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => {
                setKeywordDraft('');
                setKeyword('');
              }}
            >
              清除
            </button>
          ) : null}
        </div>

        {!data.rows.length ? (
          <EmptyState
            icon="users"
            title="没有符合条件的合作者"
            description={
              data.summary.total
                ? '换个状态、门店或关键词再试试。'
                : '先「生成合作邀请」，把链接或二维码发给合作者，手机填完资料后在这里审核。'
            }
          />
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>合作者</th>
                  <th>花名英文</th>
                  <th>手机号</th>
                  <th>业务</th>
                  <th>门店</th>
                  <th>账号</th>
                  <th>状态</th>
                  <th className="actions">操作</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => {
                  const meta = STATUS_META[row.status];
                  return (
                    <tr key={row.id}>
                      <td>
                        <div className="cell-main">
                          <span className="avatar">{row.displayName.slice(0, 1)}</span>
                          <span className="cell-title">
                            {row.displayName}
                            <span className="tiny muted"> {row.realName}</span>
                          </span>
                        </div>
                      </td>
                      <td className="small">{row.nicknameEn || '—'}</td>
                      <td className="mono small">{row.phone}</td>
                      <td className="small">{businessLineLabel(row.businessLine)}</td>
                      <td className="small">{row.stores.map((store) => store.name).join('、') || '—'}</td>
                      <td className="small">
                        {row.account ? (
                          <span>
                            {row.account.name}
                            {!row.account.active ? <span className="tiny muted"> · 已停用</span> : null}
                          </span>
                        ) : (
                          <span className="faint tiny">未绑定</span>
                        )}
                      </td>
                      <td>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </td>
                      <td className="actions">
                        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSelected(row.id)}>
                          {row.status === 'review' ? '审核' : '详情'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          disabled={agreementBusyId === row.id}
                          onClick={() => downloadAgreement(row)}
                        >
                          {agreementBusyId === row.id ? '生成中…' : '下载协议'}
                        </button>
                        {canEdit && row.status === 'review' ? (
                          <button type="button" className="btn btn-sm btn-ghost" onClick={() => remove(row)}>
                            驳回
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <p className="page-foot-note">
        合作邀请 7 天内有效、只认邀请手机号；提交后进入「待审核」，审核通过才生成可排班的合作者。
        结束合作会停用绑定账号并可选清空未来班次，结束合作不可恢复。
      </p>

      <InviteDrawer
        open={inviteOpen}
        stores={storesQ.data?.stores || []}
        onClose={() => setInviteOpen(false)}
        onChanged={() => query.reload({ silent: true })}
      />
      <EmployeeDrawer
        employeeId={selected}
        canEdit={canEdit}
        canSensitive={canSensitive}
        stores={storesQ.data?.stores || []}
        onClose={() => setSelected(null)}
        onChanged={() => query.reload({ silent: true })}
      />
    </>
  );
}

/* ------------------------------- 邀请 ------------------------------- */

function InviteDrawer({
  open,
  stores,
  onClose,
  onChanged
}: {
  open: boolean;
  stores: Store[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const notify = useToast();
  const [phone, setPhone] = useState('');
  const [storeIds, setStoreIds] = useState<string[]>([]);
  const [days, setDays] = useState('7');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedEmployeeInvite | null>(null);
  const invitesQ = useApi(() => api.adminEmployeeInvites(), [open]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setCreated(null);
    setPhone('');
    setDays('7');
    setStoreIds(stores[0] ? [stores[0].id] : []);
  }, [open, stores]);

  useEffect(() => {
    if (open) invitesQ.reload({ silent: true }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((item) => item !== id) : [...list, id];

  const link = created ? `${window.location.origin}${created.path}` : '';

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.adminCreateEmployeeInvite({
        phone: phone.trim(),
        storeIds,
        expiresInDays: Number(days)
      });
      setCreated(result);
      notify('邀请已生成，发给合作者填写');
      invitesQ.reload({ silent: true }).catch(() => undefined);
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '生成失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      notify('链接已复制', 'ok');
    } catch {
      notify('复制失败，请手动选中链接复制', 'warn');
    }
  };

  const revoke = async (invite: EmployeeInvite) => {
    try {
      await api.adminRevokeEmployeeInvite(invite.id);
      notify('邀请已作废');
      await invitesQ.reload({ silent: true });
    } catch (err) {
      notify(err instanceof ApiError ? err.message : '作废失败', 'danger');
    }
  };

  return (
    <Drawer
      open={open}
      title="合作邀请"
      subtitle="发给合作者的 H5 链接：本人填资料、传身份证，提交后进入待审核"
      onClose={busy ? () => undefined : onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            关闭
          </button>
          <button type="button" className="btn btn-primary" onClick={create} disabled={busy}>
            {busy ? '生成中…' : '生成邀请'}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="合作者手机号" hint="必须是合作者本人微信/手机号，提交时校验一致">
          <input
            value={phone}
            maxLength={11}
            inputMode="numeric"
            onChange={(event) => setPhone(event.target.value.replace(/\D/g, ''))}
            placeholder="11 位手机号"
          />
        </Field>
        <Field label="有效期">
          <select value={days} onChange={(event) => setDays(event.target.value)}>
            <option value="1">1 天</option>
            <option value="3">3 天</option>
            <option value="7">7 天（默认）</option>
            <option value="14">14 天</option>
            <option value="30">30 天</option>
          </select>
        </Field>
        <div className="span-2">
          <div className="cust-sheet-label">合作门店</div>
          <div className="perm-list">
            {stores.map((store) => (
              <label className="perm-check" key={store.id}>
                <input
                  type="checkbox"
                  checked={storeIds.includes(store.id)}
                  onChange={() => setStoreIds((list) => toggle(list, store.id))}
                />
                {store.name}
              </label>
            ))}
          </div>
        </div>
      </div>

      <InlineError message={error} />

      {created ? (
        <div className="notice" style={{ display: 'block' }}>
          <div className="flex" style={{ alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <img
              src={qrDataUrl(link)}
              alt="合作邀请二维码"
              width={132}
              height={132}
              style={{ background: '#fff', borderRadius: 8 }}
            />
            <div style={{ flex: 1, minWidth: 220 }}>
              <p className="small">
                发给 <strong>{created.phone}</strong>，有效期至 {dateTimeText(created.expiresAt)}
              </p>
              <input readOnly value={link} onFocus={(event) => event.target.select()} aria-label="邀请链接" />
              <div className="row-gap" style={{ marginTop: 8 }}>
                <button type="button" className="btn btn-sm btn-primary" onClick={copy}>
                  复制链接
                </button>
                <a className="btn btn-sm btn-ghost" href={link} target="_blank" rel="noreferrer">
                  打开填写页
                </a>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <h4 className="drawer-sub">最近邀请</h4>
      {invitesQ.loading && !invitesQ.data ? <Spinner label="正在读取邀请" /> : null}
      {invitesQ.data?.rows.length ? (
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>手机号</th>
                <th>门店</th>
                <th>状态</th>
                <th>有效期</th>
                <th className="actions">操作</th>
              </tr>
            </thead>
            <tbody>
              {invitesQ.data.rows.map((row) => {
                const meta = INVITE_META[row.status];
                return (
                  <tr key={row.id}>
                    <td className="mono small">{row.phone}</td>
                    <td className="small">{row.stores.map((store) => store.name).join('、')}</td>
                    <td>
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                      {row.employee ? <span className="tiny muted"> {row.employee.displayName}</span> : null}
                    </td>
                    <td className="small muted">{dateTimeText(row.expiresAt)}</td>
                    <td className="actions">
                      {row.status === 'pending' ? (
                        <button type="button" className="btn btn-sm btn-ghost" onClick={() => revoke(row)}>
                          作废
                        </button>
                      ) : (
                        <span className="faint tiny">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : invitesQ.data ? (
        <p className="muted small">还没有发出过邀请。</p>
      ) : null}
    </Drawer>
  );
}

/* ------------------------------- 详情 / 审核 ------------------------------- */

function EmployeeDrawer({
  employeeId,
  canEdit,
  canSensitive,
  stores,
  onClose,
  onChanged
}: {
  employeeId: string | null;
  canEdit: boolean;
  canSensitive: boolean;
  stores: Store[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const notify = useToast();
  const confirm = useConfirm();
  const query = useApi(
    () => (employeeId ? api.adminEmployee(employeeId) : Promise.resolve(null)),
    [employeeId]
  );
  const accountsQ = useApi(
    () => (canEdit ? api.adminEmployeeAccounts() : Promise.resolve({ rows: [] as EmployeeAccount[] })),
    [employeeId, canEdit]
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noticeOpen, setNoticeOpen] = useState<null | 'suspend' | 'leave'>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const detail = query.data;

  const refresh = async () => {
    await query.reload({ silent: true });
    onChanged();
  };

  const approve = async (body: { hireDate?: string; storeIds?: string[]; userId?: string | null }) => {
    if (!employeeId) return;
    setBusy(true);
    setError(null);
    try {
      await api.adminApproveEmployee(employeeId, body);
      notify('合作资料已审核通过');
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '审核失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  const resume = async () => {
    if (!employeeId) return;
    setBusy(true);
    setError(null);
    try {
      await api.adminEmployeeStatus(employeeId, { status: 'active' });
      notify('已恢复合作');
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '操作失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = async (input: { status: 'suspended' | 'left'; reason: string; clear?: boolean }) => {
    if (!employeeId) return;
    setBusy(true);
    setError(null);
    try {
      await api.adminEmployeeStatus(employeeId, {
        status: input.status,
        reason: input.reason,
        clearFutureShifts: input.clear
      });
      notify(input.status === 'left' ? '已结束合作' : '已暂停合作');
      setNoticeOpen(null);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '操作失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  const bind = async (userId: string | null) => {
    if (!employeeId) return;
    setBusy(true);
    setError(null);
    try {
      await api.adminEmployeeBinding(employeeId, userId);
      notify(userId ? '账号已绑定' : '绑定已解除');
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '绑定失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    setEditOpen(false);
    setEditError(null);
  }, [employeeId]);

  const saveProfile = async (body: EmployeeEditBody) => {
    if (!employeeId) return;
    setEditBusy(true);
    setEditError(null);
    try {
      await api.adminUpdateEmployee(employeeId, body);
      notify('合作者资料已更新');
      setEditOpen(false);
      await refresh();
    } catch (err) {
      setEditError(err instanceof ApiError ? err.message : '保存失败，请稍后重试');
    } finally {
      setEditBusy(false);
    }
  };

  const remove = async () => {
    if (!employeeId || !detail) return;
    const ok = await confirm({
      title: '驳回并删除这份合作资料？',
      message: `${detail.displayName} 的资料与证件照会一起删除，之后需要重新发邀请。`,
      confirmText: '删除',
      tone: 'danger'
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api.adminRemoveEmployee(employeeId);
      notify('合作资料已删除');
      onChanged();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '删除失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open={!!employeeId}
      title={detail ? `${detail.displayName} · ${detail.realName}` : '合作者详情'}
      subtitle={detail ? `${STATUS_META[detail.status].label}｜${detail.stores.map((s) => s.name).join('、') || '未分配门店'}` : undefined}
      onClose={busy ? () => undefined : onClose}
      footer={
        <div className="flex" style={{ gap: 8 }}>
          {canEdit && detail && ['review', 'active', 'suspended'].includes(detail.status) ? (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setEditError(null);
                setEditOpen(true);
              }}
              disabled={busy}
            >
              编辑资料
            </button>
          ) : null}
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            关闭
          </button>
        </div>
      }
    >
      {query.loading && !detail ? <Spinner label="正在读取合作者资料" /> : null}
      <InlineError message={query.error || error} />
      {detail ? (
        <>
          {detail.status === 'review' ? (
            <ReviewForm
              detail={detail}
              accounts={accountsQ.data?.rows || []}
              canSensitive={canSensitive}
              busy={busy}
              onSubmit={approve}
              onRemove={remove}
            />
          ) : (
            <ProfileSection
              detail={detail}
              canSensitive={canSensitive}
              canEdit={canEdit}
              busy={busy}
              onBind={bind}
              onResume={resume}
              onSuspend={() => setNoticeOpen('suspend')}
              onLeave={() => setNoticeOpen('leave')}
              accounts={accountsQ.data?.rows || []}
            />
          )}
        </>
      ) : null}

      <StatusReasonModal
        mode={noticeOpen}
        employeeName={detail?.displayName || ''}
        busy={busy}
        onClose={() => setNoticeOpen(null)}
        onSubmit={(reason, clear) =>
          changeStatus({
            status: noticeOpen === 'leave' ? 'left' : 'suspended',
            reason,
            clear
          })
        }
      />

      {detail ? (
        <EmployeeEditModal
          open={editOpen}
          detail={detail}
          canSensitive={canSensitive}
          stores={stores}
          busy={editBusy}
          error={editError}
          onClose={() => (editBusy ? undefined : setEditOpen(false))}
          onSubmit={saveProfile}
        />
      ) : null}
    </Drawer>
  );
}

function ProfileSection({
  detail,
  canSensitive,
  canEdit,
  busy,
  accounts,
  onBind,
  onResume,
  onSuspend,
  onLeave
}: {
  detail: EmployeeDetail;
  canSensitive: boolean;
  canEdit: boolean;
  busy: boolean;
  accounts: EmployeeAccount[];
  onBind: (userId: string | null) => void;
  onResume: () => void;
  onSuspend: () => void;
  onLeave: () => void;
}) {
  const [accountId, setAccountId] = useState(detail.account?.id || '');
  const [docs, setDocs] = useState<{ idFront?: string; idBack?: string }>({});
  const [docsError, setDocsError] = useState<string | null>(null);
  const [docsBusy, setDocsBusy] = useState(false);
  const docsRef = useRef<{ idFront?: string; idBack?: string }>({});

  useEffect(() => {
    docsRef.current = docs;
  }, [docs]);

  useEffect(() => {
    return () => {
      Object.values(docsRef.current).forEach((url) => url && URL.revokeObjectURL(url));
    };
  }, [detail.id]);

  useEffect(() => {
    setAccountId(detail.account?.id || '');
    setDocs({});
    setDocsError(null);
  }, [detail.id, detail.account?.id]);

  const loadDocs = async () => {
    setDocsBusy(true);
    setDocsError(null);
    try {
      const [front, back] = await Promise.all([
        api.adminEmployeeDocument(detail.id, 'idFront'),
        api.adminEmployeeDocument(detail.id, 'idBack')
      ]);
      Object.values(docs).forEach((url) => url && URL.revokeObjectURL(url));
      setDocs({ idFront: front, idBack: back });
    } catch (err) {
      setDocsError(err instanceof ApiError ? err.message : '证件照加载失败');
    } finally {
      setDocsBusy(false);
    }
  };

  const accountsFree = accounts.filter((row) => !row.boundEmployee || row.boundEmployee.id === detail.id);

  return (
    <>
      <h4 className="drawer-sub">基本资料</h4>
      <div className="form-grid">
        <Field label="真实姓名">
          <input value={detail.realName} readOnly />
        </Field>
        <Field label="花名">
          <input value={detail.nickname || '—'} readOnly />
        </Field>
        <Field label="花名英文">
          <input value={detail.nicknameEn || '—'} readOnly />
        </Field>
        <Field label="手机号">
          <input value={detail.phone} readOnly />
        </Field>
        <Field label="性别">
          <input value={detail.gender === 2 ? '女' : detail.gender === 1 ? '男' : '—'} readOnly />
        </Field>
        <Field label="生日">
          <input value={detail.birthday || '—'} readOnly />
        </Field>
        <Field label="衣服尺码">
          <input value={detail.uniformSize || '—'} readOnly />
        </Field>
        <Field label="鞋码">
          <input value={detail.shoeSize || '—'} readOnly />
        </Field>
        <Field label="所属业务">
          <input value={businessLineLabel(detail.businessLine)} readOnly />
        </Field>
        <Field label="住宿方式">
          <input value={residenceTypeLabel(detail.residenceType)} readOnly />
        </Field>
        <Field label="常住地址" className="span-2">
          <input value={residenceLabel(detail.residenceType, detail.address)} readOnly />
        </Field>
        <Field label="加入日期">
          <input value={detail.hireDate || '—'} readOnly />
        </Field>
        {detail.status === 'left' ? (
          <>
            <Field label="结束日期">
              <input value={detail.leaveDate || '—'} readOnly />
            </Field>
            <Field label="结束原因">
              <input value={detail.leaveReason || '—'} readOnly />
            </Field>
          </>
        ) : null}
        {detail.status === 'suspended' ? (
          <Field label="暂停原因" className="span-2">
            <input value={detail.suspendReason || '—'} readOnly />
          </Field>
        ) : null}
      </div>

      <h4 className="drawer-sub">证件与银行卡</h4>
      <div className="form-grid">
        <Field label="身份证号">
          <input value={detail.sensitive.idNumber || '—'} readOnly />
        </Field>
        <Field label="银行卡号">
          <input value={detail.sensitive.bankAccount || '—'} readOnly />
        </Field>
        <div className="span-2">
          {canSensitive ? (
            <>
              <div className="flex" style={{ alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span className="cust-sheet-label">证件照</span>
                <button type="button" className="btn btn-sm btn-ghost" onClick={loadDocs} disabled={docsBusy}>
                  {docsBusy ? '加载中…' : docs.idFront ? '重新加载' : '加载证件照（写日志）'}
                </button>
              </div>
              {docsError ? <InlineError message={docsError} /> : null}
              {docs.idFront || docs.idBack ? (
                <div className="flex" style={{ gap: 12, marginTop: 8, flexWrap: 'wrap' }}>
                  {docs.idFront ? (
                    <a href={docs.idFront} target="_blank" rel="noreferrer">
                      <img src={docs.idFront} alt="身份证正面" style={{ width: 200, borderRadius: 8, display: 'block' }} />
                      <span className="tiny muted">身份证正面</span>
                    </a>
                  ) : null}
                  {docs.idBack ? (
                    <a href={docs.idBack} target="_blank" rel="noreferrer">
                      <img src={docs.idBack} alt="身份证反面" style={{ width: 200, borderRadius: 8, display: 'block' }} />
                      <span className="tiny muted">身份证反面</span>
                    </a>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : (
            <p className="muted small">证件照需要「敏感信息查看」权限。</p>
          )}
        </div>
      </div>

      <h4 className="drawer-sub">登录账号</h4>
      {canEdit && detail.status !== 'left' ? (
        <div className="flex" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <select value={accountId} onChange={(event) => setAccountId(event.target.value)} aria-label="选择账号">
            <option value="">不绑定</option>
            {accountsFree.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}（{account.username}）
                {account.boundEmployee && account.boundEmployee.id !== detail.id ? ' · 已占用' : ''}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy || accountId === (detail.account?.id || '')}
            onClick={() => onBind(accountId || null)}
          >
            保存绑定
          </button>
        </div>
      ) : (
        <p className="small">{detail.account ? `${detail.account.name}（${detail.account.username}）` : '未绑定登录账号'}</p>
      )}

      {canEdit && (detail.status === 'active' || detail.status === 'suspended') ? (
        <>
          <h4 className="drawer-sub">合作状态</h4>
          <div className="flex" style={{ gap: 8, flexWrap: 'wrap' }}>
            {detail.status === 'active' ? (
              <button type="button" className="btn btn-sm" disabled={busy} onClick={onSuspend}>
                暂停合作
              </button>
            ) : (
              <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={onResume}>
                恢复合作
              </button>
            )}
            <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={onLeave}>
              结束合作
            </button>
          </div>
          <p className="muted small">
            {detail.openSessions ? `还有 ${detail.openSessions} 段未闭合时段，需先在「在店看板」处理才能结束合作。` : '暂停合作期间不参与排班，但账号仍可登录；结束合作会停用账号且不可恢复。'}
          </p>
        </>
      ) : null}
    </>
  );
}

function ReviewForm({
  detail,
  accounts,
  canSensitive,
  busy,
  onSubmit,
  onRemove
}: {
  detail: EmployeeDetail;
  accounts: EmployeeAccount[];
  canSensitive: boolean;
  busy: boolean;
  onSubmit: (body: { hireDate?: string; storeIds?: string[]; userId?: string | null }) => void;
  onRemove: () => void;
}) {
  const [hireDate, setHireDate] = useState(todayText());
  const [storeIds, setStoreIds] = useState<string[]>(detail.stores.map((store) => store.id));
  const [accountId, setAccountId] = useState('');
  const [docs, setDocs] = useState<{ idFront?: string; idBack?: string }>({});
  const [docsError, setDocsError] = useState<string | null>(null);
  const [docsBusy, setDocsBusy] = useState(false);
  const docsRef = useRef<{ idFront?: string; idBack?: string }>({});

  useEffect(() => {
    docsRef.current = docs;
  }, [docs]);

  useEffect(() => {
    return () => {
      Object.values(docsRef.current).forEach((url) => url && URL.revokeObjectURL(url));
    };
  }, [detail.id]);

  useEffect(() => {
    setStoreIds(detail.stores.map((store) => store.id));
    setAccountId('');
    setDocs({});
    setDocsError(null);
  }, [detail.id]);

  const loadDocs = async () => {
    setDocsBusy(true);
    setDocsError(null);
    try {
      const [front, back] = await Promise.all([
        api.adminEmployeeDocument(detail.id, 'idFront'),
        api.adminEmployeeDocument(detail.id, 'idBack')
      ]);
      Object.values(docs).forEach((url) => url && URL.revokeObjectURL(url));
      setDocs({ idFront: front, idBack: back });
    } catch (err) {
      setDocsError(err instanceof ApiError ? err.message : '证件照加载失败');
    } finally {
      setDocsBusy(false);
    }
  };

  const accountsFree = accounts.filter((row) => !row.boundEmployee);

  return (
    <>
      <div className="notice">
        <Icon name="alert" size={15} />
        <span>待审核：核对证件照与身份证号后选择加入日期、门店与账号。审核通过后才会出现在排班表里。</span>
      </div>

      <h4 className="drawer-sub">提交资料</h4>
      <div className="form-grid">
        <Field label="真实姓名">
          <input value={detail.realName} readOnly />
        </Field>
        <Field label="花名">
          <input value={detail.nickname || '—'} readOnly />
        </Field>
        <Field label="花名英文">
          <input value={detail.nicknameEn || '—'} readOnly />
        </Field>
        <Field label="手机号">
          <input value={detail.phone} readOnly />
        </Field>
        <Field label="性别">
          <input value={detail.gender === 2 ? '女' : detail.gender === 1 ? '男' : '—'} readOnly />
        </Field>
        <Field label="生日">
          <input value={detail.birthday || '—'} readOnly />
        </Field>
        <Field label="衣服尺码">
          <input value={detail.uniformSize || '—'} readOnly />
        </Field>
        <Field label="鞋码">
          <input value={detail.shoeSize || '—'} readOnly />
        </Field>
        <Field label="所属业务">
          <input value={businessLineLabel(detail.businessLine)} readOnly />
        </Field>
        <Field label="住宿方式">
          <input value={residenceTypeLabel(detail.residenceType)} readOnly />
        </Field>
        <Field label="常住地址" className="span-2">
          <input value={residenceLabel(detail.residenceType, detail.address)} readOnly />
        </Field>
      </div>

      <div className="form-grid">
        <Field label="身份证号">
          <input value={detail.sensitive.idNumber || '—'} readOnly />
        </Field>
        <Field label="银行卡号">
          <input value={detail.sensitive.bankAccount || '—'} readOnly />
        </Field>
      </div>

      {canSensitive ? (
        <>
          <div className="flex" style={{ alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span className="cust-sheet-label">证件照</span>
            <button type="button" className="btn btn-sm btn-ghost" onClick={loadDocs} disabled={docsBusy}>
              {docsBusy ? '加载中…' : docs.idFront ? '重新加载' : '加载证件照（写日志）'}
            </button>
          </div>
          {docsError ? <InlineError message={docsError} /> : null}
          {docs.idFront || docs.idBack ? (
            <div className="flex" style={{ gap: 12, marginTop: 8, flexWrap: 'wrap' }}>
              {docs.idFront ? (
                <a href={docs.idFront} target="_blank" rel="noreferrer">
                  <img src={docs.idFront} alt="身份证正面" style={{ width: 220, borderRadius: 8, display: 'block' }} />
                  <span className="tiny muted">身份证正面</span>
                </a>
              ) : null}
              {docs.idBack ? (
                <a href={docs.idBack} target="_blank" rel="noreferrer">
                  <img src={docs.idBack} alt="身份证反面" style={{ width: 220, borderRadius: 8, display: 'block' }} />
                  <span className="tiny muted">身份证反面</span>
                </a>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}

      <h4 className="drawer-sub">审核</h4>
      <div className="form-grid">
        <Field label="加入日期">
          <input type="date" value={hireDate} onChange={(event) => setHireDate(event.target.value)} />
        </Field>
        <Field label="绑定账号" hint="可选；没有账号也能先登记，之后再绑定">
          <select value={accountId} onChange={(event) => setAccountId(event.target.value)}>
            <option value="">不绑定</option>
            {accountsFree.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}（{account.username}）
              </option>
            ))}
          </select>
        </Field>
        <div className="span-2">
          <div className="cust-sheet-label">合作门店</div>
          <div className="perm-list">
            {detail.stores.map((store) => (
              <label className="perm-check" key={store.id}>
                <input
                  type="checkbox"
                  checked={storeIds.includes(store.id)}
                  onChange={() =>
                    setStoreIds((list) =>
                      list.includes(store.id) ? list.filter((item) => item !== store.id) : [...list, store.id]
                    )
                  }
                />
                {store.name}
              </label>
            ))}
          </div>
        </div>
      </div>

      <div className="flex" style={{ gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || !canSensitive || !storeIds.length}
          onClick={() => onSubmit({ hireDate, storeIds, userId: accountId || null })}
        >
          {busy ? '提交中…' : '审核通过'}
        </button>
        <button type="button" className="btn btn-danger" disabled={busy} onClick={onRemove}>
          驳回并删除
        </button>
      </div>
      {!canSensitive ? <p className="muted small">当前账号缺少「敏感信息查看」权限，不能审核合作资料。</p> : null}
    </>
  );
}

function StatusReasonModal({
  mode,
  employeeName,
  busy,
  onClose,
  onSubmit
}: {
  mode: null | 'suspend' | 'leave';
  employeeName: string;
  busy: boolean;
  onClose: () => void;
  onSubmit: (reason: string, clear: boolean) => void;
}) {
  const [reason, setReason] = useState('');
  const [clear, setClear] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!mode) return;
    setReason('');
    setClear(true);
    setError(null);
  }, [mode]);

  const isLeave = mode === 'leave';

  return (
    <Modal
      open={!!mode}
      title={isLeave ? `结束合作 · ${employeeName}` : `暂停合作 · ${employeeName}`}
      description={
        isLeave
          ? '结束合作不可恢复；绑定账号会被停用，历史工时与结算保留。'
          : '暂停合作期间不参与排班与到店，账号仍可登录。'
      }
      onClose={busy ? () => undefined : onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            取消
          </button>
          <button
            type="button"
            className={`btn ${isLeave ? 'btn-danger' : 'btn-primary'}`}
            disabled={busy}
            onClick={() => {
              if (reason.trim().length < 2) {
                setError('请填写原因（至少 2 个字）');
                return;
              }
              onSubmit(reason.trim(), clear);
            }}
          >
            {busy ? '提交中…' : isLeave ? '确认结束合作' : '确认暂停合作'}
          </button>
        </>
      }
    >
      <Field label="原因" error={error}>
        <input
          value={reason}
          maxLength={200}
          onChange={(event) => {
            setReason(event.target.value);
            setError(null);
          }}
          placeholder={isLeave ? '例如：个人原因结束合作' : '例如：长期病假'}
        />
      </Field>
      {isLeave ? (
        <div className="flex" style={{ marginTop: 12 }}>
          <Switch checked={clear} onChange={setClear} label="清空未来班次" />
          <span className="small muted">清空今天之后的计划班次（实际工时不受影响）</span>
        </div>
      ) : null}
    </Modal>
  );
}
function EmployeeEditModal({
  open,
  detail,
  canSensitive,
  stores,
  busy,
  error,
  onClose,
  onSubmit
}: {
  open: boolean;
  detail: EmployeeDetail;
  canSensitive: boolean;
  stores: Store[];
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (body: EmployeeEditBody) => void;
}) {
  const emptyDraft = () => ({
    realName: detail.realName,
    nickname: detail.nickname,
    nicknameEn: detail.nicknameEn,
    phone: '',
    gender: detail.gender === 1 || detail.gender === 2 ? String(detail.gender) : '',
    birthday: detail.birthday || '',
    uniformSize: detail.uniformSize || '',
    shoeSize: detail.shoeSize || '',
    businessLine: detail.businessLine || 'teahour',
    residenceType: detail.residenceType || '',
    address: detail.address || '',
    idNumber: '',
    bankAccount: '',
    storeIds: detail.stores.map((store) => store.id)
  });
  const [form, setForm] = useState(emptyDraft);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setForm(emptyDraft());
    setLocalError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, detail.id]);

  const patch = (next: Partial<typeof form>) => setForm((current) => ({ ...current, ...next }));

  const storeOptions = [...stores];
  for (const store of detail.stores) {
    if (!storeOptions.some((item) => item.id === store.id)) storeOptions.push({ id: store.id, name: store.name } as Store);
  }

  const submit = () => {
    const body: EmployeeEditBody = {};
    const realName = form.realName.trim();
    const nickname = form.nickname.trim();
    const nicknameEn = form.nicknameEn.trim();
    if (realName !== detail.realName) body.realName = realName;
    if (nickname !== detail.nickname) body.nickname = nickname;
    if (nicknameEn !== detail.nicknameEn) body.nicknameEn = nicknameEn;
    if (form.phone.trim()) body.phone = form.phone.trim();
    const gender = Number(form.gender);
    if ((gender === 1 || gender === 2) && gender !== detail.gender) body.gender = gender as 1 | 2;
    if (form.birthday && form.birthday !== (detail.birthday || '')) body.birthday = form.birthday;
    if (form.uniformSize && form.uniformSize !== detail.uniformSize) body.uniformSize = form.uniformSize;
    if (form.shoeSize && form.shoeSize !== detail.shoeSize) body.shoeSize = form.shoeSize;
    if (form.businessLine && form.businessLine !== detail.businessLine) {
      body.businessLine = form.businessLine as EmployeeBusinessLine;
    }
    const residenceType = form.residenceType as '' | 'dorm' | 'self';
    const address = residenceType === 'dorm' ? '' : form.address.trim();
    if (residenceType === 'self' && !address) {
      setLocalError('请填写常住地址');
      return;
    }
    if (address.length > 120) {
      setLocalError('常住地址最多 120 个字');
      return;
    }
    if (residenceType && residenceType !== detail.residenceType) body.residenceType = residenceType;
    if (residenceType !== 'dorm' && address !== detail.address) body.address = address;
    if (form.idNumber.trim()) body.idNumber = form.idNumber.trim().toUpperCase();
    if (form.bankAccount.trim()) body.bankAccount = form.bankAccount.trim();
    const current = detail.stores.map((store) => store.id).sort().join(',');
    const next = [...form.storeIds].sort().join(',');
    if (current !== next) body.storeIds = form.storeIds;
    if (!Object.keys(body).length) {
      setLocalError('没有需要保存的改动');
      return;
    }
    setLocalError(null);
    onSubmit(body);
  };

  return (
    <Modal
      open={open}
      title={`编辑资料 · ${detail.displayName}`}
      description="只提交改动过的字段；身份证号与银行卡号留空表示不修改，改动会写操作日志。"
      onClose={busy ? () => undefined : onClose}
      size="lg"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            取消
          </button>
          <button type="button" className="btn btn-primary" disabled={busy || !form.realName.trim() || !form.storeIds.length} onClick={submit}>
            {busy ? '保存中…' : '保存修改'}
          </button>
        </>
      }
    >
      <InlineError message={localError || error} />
      <div className="form-grid">
        <Field label="真实姓名">
          <input value={form.realName} maxLength={30} onChange={(event) => patch({ realName: event.target.value })} />
        </Field>
        <Field label="花名（两个汉字）">
          <input value={form.nickname} maxLength={2} onChange={(event) => patch({ nickname: event.target.value })} />
        </Field>
        <Field label="花名英文">
          <input value={form.nicknameEn} maxLength={30} onChange={(event) => patch({ nicknameEn: event.target.value })} />
        </Field>
        <Field label="手机号" hint={`留空不修改；当前 ${detail.phone}`}>
          <input
            value={form.phone}
            maxLength={11}
            inputMode="numeric"
            onChange={(event) => patch({ phone: event.target.value.replace(/\D/g, '') })}
          />
        </Field>
        <Field label="性别">
          <select value={form.gender} onChange={(event) => patch({ gender: event.target.value })}>
            <option value="">不修改</option>
            <option value="1">男</option>
            <option value="2">女</option>
          </select>
        </Field>
        <Field label="生日">
          <input type="date" value={form.birthday} max={todayText()} onChange={(event) => patch({ birthday: event.target.value })} />
        </Field>
        <Field label="衣服尺码">
          <select value={form.uniformSize} onChange={(event) => patch({ uniformSize: event.target.value })}>
            <option value="">不修改</option>
            {UNIFORM_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </Field>
        <Field label="鞋码">
          <select value={form.shoeSize} onChange={(event) => patch({ shoeSize: event.target.value })}>
            <option value="">不修改</option>
            {SHOE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </Field>
        <Field label="所属业务">
          <select
            value={form.businessLine}
            onChange={(event) => patch({ businessLine: event.target.value as EmployeeBusinessLine })}
          >
            {BUSINESS_LINE_OPTIONS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="住宿方式">
          <select
            value={form.residenceType}
            onChange={(event) => patch({ residenceType: event.target.value as '' | 'dorm' | 'self' })}
          >
            <option value="">未填写</option>
            <option value="dorm">住宿舍</option>
            <option value="self">自己填住址</option>
          </select>
        </Field>
        <Field label="常住地址" className="span-2">
          <input
            value={form.residenceType === 'dorm' ? '' : form.address}
            disabled={form.residenceType !== 'self'}
            maxLength={120}
            placeholder={form.residenceType === 'dorm' ? '住宿舍无需填写地址' : '选择「自己填住址」后填写'}
            onChange={(event) => patch({ address: event.target.value })}
          />
        </Field>
        <div className="span-2">
          <div className="cust-sheet-label">合作门店</div>
          <div className="perm-list">
            {storeOptions.map((store) => (
              <label className="perm-check" key={store.id}>
                <input
                  type="checkbox"
                  checked={form.storeIds.includes(store.id)}
                  onChange={() =>
                    patch({
                      storeIds: form.storeIds.includes(store.id)
                        ? form.storeIds.filter((item) => item !== store.id)
                        : [...form.storeIds, store.id]
                    })
                  }
                />
                {store.name}
              </label>
            ))}
          </div>
        </div>
      </div>

      <h4 className="drawer-sub">敏感信息</h4>
      {canSensitive ? (
        <div className="form-grid">
          <Field label="身份证号" hint="留空不修改；生日需与身份证一致">
            <input
              value={form.idNumber}
              maxLength={18}
              onChange={(event) => patch({ idNumber: event.target.value.toUpperCase() })}
              placeholder={detail.sensitive.idNumber || '留空不修改'}
            />
          </Field>
          <Field label="银行卡号" hint="留空不修改；16–19 位数字">
            <input
              value={form.bankAccount}
              maxLength={23}
              inputMode="numeric"
              onChange={(event) => patch({ bankAccount: event.target.value.replace(/[^\d\s]/g, '') })}
              placeholder={detail.sensitive.bankAccount || '留空不修改'}
            />
          </Field>
        </div>
      ) : (
        <p className="muted small">身份证号与银行卡号需要「敏感信息查看」权限才能修改；其余资料可正常维护。</p>
      )}
    </Modal>
  );
}
