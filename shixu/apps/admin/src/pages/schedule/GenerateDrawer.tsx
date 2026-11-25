import React, { useEffect, useState } from 'react';
import { api, ApiError } from '../../lib/api';
import { monthText, shiftText } from '../../lib/attendance';
import type { GeneratePreview } from '../../lib/types';
import { InlineError, Spinner, useToast } from '../../components/ui';
import { Drawer } from '../../components/ui';
import { Icon } from '../../components/Icons';

/**
 * 生成预览：先把「排成什么样」摆出来，店长点「采用」才落库。
 *
 * 预览与落库是同一个接口的 dryRun 两个分支，所以看到的就是写进去的。
 * 缺口与预警直接来自服务端，这里只负责把话说清楚。
 */
export function GenerateDrawer({
  open,
  storeId,
  storeName,
  month,
  onClose,
  onAdopted
}: {
  open: boolean;
  storeId: string;
  storeName: string;
  month: string;
  onClose: () => void;
  onAdopted: () => Promise<void> | void;
}) {
  const notify = useToast();
  const [preview, setPreview] = useState<GeneratePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    if (!open || !storeId || !month) return;
    let alive = true;
    setLoading(true);
    setError(null);
    setPreview(null);
    api
      .attendanceGenerateShifts({ storeId, month, dryRun: true })
      .then((data) => alive && setPreview(data))
      .catch((err) => alive && setError(err instanceof ApiError ? err.message : '生成预览失败，请稍后重试'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [open, storeId, month]);

  const adopt = async () => {
    setApplying(true);
    setError(null);
    try {
      const data = await api.attendanceGenerateShifts({ storeId, month, dryRun: false });
      notify(`已按规则排好 ${monthText(month)}：${data.stats.filledSegments} 段`);
      await onAdopted();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '生成失败，请稍后重试');
    } finally {
      setApplying(false);
    }
  };

  const stats = preview?.stats;
  const gapDays = new Set(preview?.gaps.map((row) => row.date) ?? []);
  const summary = stats
    ? `覆盖 ${stats.businessDays} 个营业日，共 ${stats.neededSegments} 段；已排 ${stats.filledSegments} 段` +
      (stats.gapDays ? `，${stats.gapDays} 天有缺口` : '，没有缺口') +
      (stats.surplusSegments ? `；本周余量合计 ${stats.surplusSegments} 段` : '')
    : '';

  return (
    <Drawer
      open={open}
      title={`按规则排 ${monthText(month)}`}
      subtitle={`${storeName}｜只会重排「预排」的格子，手改过的定稿一格都不动`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={applying}>
            放弃
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={adopt}
            disabled={applying || loading || !preview || !preview.assignments.length}
          >
            {applying ? '写入中…' : preview ? `采用这版（${preview.stats.filledSegments} 段）` : '采用'}
          </button>
        </>
      }
    >
      {loading ? <Spinner label="正在计算排班" /> : null}
      {error ? <InlineError message={error} /> : null}

      {preview ? (
        <>
          <p className="muted small">{summary}</p>

          {preview.warnings.length ? (
            <div className="notice">
              <Icon name="alert" size={15} />
              <span>
                {preview.warnings.map((text) => (
                  <span key={text} className="notice-line">
                    {text}
                  </span>
                ))}
              </span>
            </div>
          ) : null}

          {preview.gaps.length ? (
            <>
              <h4 className="drawer-sub">排不开的地方（{gapDays.size} 天）</h4>
              <ul className="plain-list">
                {preview.gaps.slice(0, 40).map((row) => (
                  <li key={`${row.date}-${row.startMin}`}>
                    <strong className="mono">{row.date}</strong> 缺 {shiftText(row.startMin, row.endMin)}：
                    {row.reason}
                  </li>
                ))}
              </ul>
              {preview.gaps.length > 40 ? (
                <p className="muted small">另有 {preview.gaps.length - 40} 段缺口未列出，采用后可以在月历里看红点。</p>
              ) : null}
            </>
          ) : (
            <p className="muted small">每个营业日的早晚两段都排到人了。</p>
          )}

          <h4 className="drawer-sub">这版怎么写的</h4>
          <ul className="plain-list">
            <li>营业时间决定每天几段：8 小时内一段，8–16 小时拆早晚两段各 8 小时。</li>
            <li>同一个人一天只排一段；已定稿的格子既不参与分配，也不会被覆盖。</li>
            <li>先满足休息天数，再按连续上班上限让位；让位过的周会写在上面。</li>
          </ul>
        </>
      ) : null}
    </Drawer>
  );
}