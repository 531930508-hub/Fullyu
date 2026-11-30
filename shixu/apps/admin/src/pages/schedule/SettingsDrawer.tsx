import React, { useEffect, useState } from 'react';
import { api, ApiError } from '../../lib/api';
import { minutesText, shiftClock, timeOptions } from '../../lib/attendance';
import type { BusinessHourRow, ScheduleSettings } from '../../lib/types';
import { Drawer, InlineError, Segmented, Spinner, Switch, useToast } from '../../components/ui';
import { Link } from 'react-router-dom';

const WEEKDAY_LABEL = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

/**
 * 排班规则：营业时间 7 行 + 每人每周休息天数。
 *
 * 营业时间在这里改，不会回写门店页的展示文案（那句话是给顾客看的，可能是「暂未营业」）。
 * 两边不一致只提示，让店长自己决定要不要去门店页同步。
 */
export function SettingsDrawer({
  open,
  storeId,
  onClose,
  onSaved
}: {
  open: boolean;
  storeId: string;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const notify = useToast();
  const [data, setData] = useState<ScheduleSettings | null>(null);
  const [hours, setHours] = useState<BusinessHourRow[]>([]);
  const [rules, setRules] = useState<Array<{ employeeId: string; restDaysPerWeek: number }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [savingHours, setSavingHours] = useState(false);
  const [savingRules, setSavingRules] = useState(false);

  useEffect(() => {
    if (!open || !storeId) return;
    let alive = true;
    setError(null);
    setData(null);
    api
      .attendanceScheduleSettings(storeId)
      .then((next) => {
        if (!alive) return;
        setData(next);
        setHours(next.businessHours);
        setRules(next.restRules.map((row) => ({ employeeId: row.employeeId, restDaysPerWeek: row.restDaysPerWeek })));
      })
      .catch((err) => alive && setError(err instanceof ApiError ? err.message : '读取规则失败，请稍后重试'));
    return () => {
      alive = false;
    };
  }, [open, storeId]);

  const patchHour = (weekday: number, patch: Partial<BusinessHourRow>) =>
    setHours((current) => current.map((row) => (row.weekday === weekday ? { ...row, ...patch } : row)));

  const submitHours = async () => {
    if (!data) return;
    setSavingHours(true);
    setError(null);
    try {
      await api.attendanceSaveBusinessHours({ storeId: data.storeId, hours });
      notify('营业时间已保存');
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '保存失败，请稍后重试');
    } finally {
      setSavingHours(false);
    }
  };

  const submitRules = async () => {
    if (!data) return;
    setSavingRules(true);
    setError(null);
    try {
      const result = await api.attendanceSaveRestRules({
        storeId: data.storeId,
        rules: rules.map((row) => ({
          employeeId: row.employeeId,
          restDaysPerWeek: row.restDaysPerWeek,
          maxConsecutiveDays: data.restRules.find((item) => item.employeeId === row.employeeId)?.maxConsecutiveDays ?? 6
        }))
      });
      setData({ ...data, restRules: result.restRules, feasibility: result.feasibility });
      notify('休息规则已保存');
      await onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '保存失败，请稍后重试');
    } finally {
      setSavingRules(false);
    }
  };

  const openDays = hours.filter((row) => !row.closed && row.closeMin > row.openMin).length;

  return (
    <Drawer
      open={open}
      title="排班规则"
      subtitle={data ? `${data.storeName}｜营业时间决定每天几段，休息规则决定每人每周休几天` : '读取中'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            关闭
          </button>
          <button type="button" className="btn" onClick={submitRules} disabled={savingRules || !data}>
            {savingRules ? '保存中…' : '保存休息规则'}
          </button>
          <button type="button" className="btn btn-primary" onClick={submitHours} disabled={savingHours || !data}>
            {savingHours ? '保存中…' : '保存营业时间'}
          </button>
        </>
      }
    >
      {error ? <InlineError message={error} /> : null}
      {!data ? <Spinner label="正在读取规则" /> : null}

      {data ? (
        <>
          {data.hoursMismatch ? (
            <div className="notice">
              <span>
                门店页写的营业时间是「{data.hoursDisplay || '未填写'}」，和这里排班用的时间对不上。
                顾客看到的是门店页那句，排班用的是这里的时间。
                <Link to="/admin/stores">去门店页同步</Link>
              </span>
            </div>
          ) : null}

          <h4 className="drawer-sub">营业时间</h4>
          <div className="hour-grid">
            {hours.map((row) => (
              <div key={row.weekday} className={`hour-row ${row.closed ? 'is-closed' : ''}`}>
                <span className="hour-day">{WEEKDAY_LABEL[row.weekday - 1]}</span>
                <select
                  value={shiftClock(row.openMin)}
                  aria-label={`${WEEKDAY_LABEL[row.weekday - 1]}营业开始`}
                  disabled={row.closed}
                  onChange={(event) => patchHour(row.weekday, { openMin: Number(event.target.value.split(':')[0]) * 60 + Number(event.target.value.split(':')[1]) })}
                >
                  {timeOptions(0, 1410).map((minute) => (
                    <option key={minute} value={shiftClock(minute)}>
                      {shiftClock(minute)}
                    </option>
                  ))}
                </select>
                <span className="muted">到</span>
                <select
                  value={shiftClock(row.closeMin)}
                  aria-label={`${WEEKDAY_LABEL[row.weekday - 1]}营业结束`}
                  disabled={row.closed}
                  onChange={(event) => patchHour(row.weekday, { closeMin: Number(event.target.value.split(':')[0]) * 60 + Number(event.target.value.split(':')[1]) })}
                >
                  {timeOptions(30, 1440).map((minute) => (
                    <option key={minute} value={shiftClock(minute)}>
                      {shiftClock(minute)}
                    </option>
                  ))}
                </select>
                <span className="hour-span muted small">
                  {row.closed
                    ? '闭店'
                    : row.closeMin > row.openMin
                      ? `${minutesText(row.closeMin - row.openMin)}`
                      : '未设置'}
                </span>
                <Switch
                  checked={row.closed}
                  onChange={(checked) => patchHour(row.weekday, { closed: checked })}
                  label="闭店"
                />
              </div>
            ))}
          </div>
          <p className="muted small">
            一天营业 8 小时以内排一段，8–16 小时自动拆早晚两段各 8 小时（中间有重叠做交接）；
            超过 16 小时会被拒绝，请拆成两段营业时间。当前有 {openDays} 天营业。
          </p>

          <h4 className="drawer-sub">每人每周休息</h4>
          {!rules.length ? (
            <p className="muted small">这家店还没有可排班的合作者，先到「合作者管理」完成合作登记并分配门店。</p>
          ) : (
            <div className="rest-grid">
              {rules.map((row) => {
                const person = data.restRules.find((item) => item.employeeId === row.employeeId);
                return (
                  <div key={row.employeeId} className="rest-row">
                    <span className="rest-name">{person?.name || row.employeeId}</span>
                    <Segmented
                      value={String(row.restDaysPerWeek)}
                      onChange={(next) =>
                        setRules((current) =>
                          current.map((item) =>
                            item.employeeId === row.employeeId ? { ...item, restDaysPerWeek: Number(next) } : item
                          )
                        )
                      }
                      options={[
                        { value: '1', label: '每周休 1 天' },
                        { value: '2', label: '每周休 2 天' }
                      ]}
                    />
                  </div>
                );
              })}
            </div>
          )}

          <FeasibilityNote feasibility={data.feasibility} />
        </>
      ) : null}
    </Drawer>
  );
}

function FeasibilityNote({ feasibility }: { feasibility: ScheduleSettings['feasibility'] }) {
  const tone = feasibility.surplus < 0 ? 'warn' : 'ok';
  return (
    <div className={`feasibility ${tone === 'warn' ? 'is-warn' : ''}`}>
      <div className="feasibility-head">
        每周需要 <strong>{feasibility.need}</strong> 段，按休息规则最多排 <strong>{feasibility.capacity}</strong> 段
        {feasibility.surplus >= 0 ? `（余 ${feasibility.surplus} 段）` : `（差 ${Math.abs(feasibility.surplus)} 段）`}
      </div>
      {feasibility.restConflicts.map((text) => (
        <p key={text} className="muted small">
          {text}
        </p>
      ))}
    </div>
  );
}