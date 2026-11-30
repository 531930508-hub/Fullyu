import React from 'react';
import type { DayStat, ShiftCell, ShiftMatrix, ShiftRow } from '../../lib/types';
import { SHIFT_ROW_STATUS_LABEL, SHIFT_SOURCE_LABEL, monthText, shiftClock, shiftText, weekdayText } from '../../lib/attendance';
import { Badge } from '../../components/ui';

/**
 * 月历：人 × 天，整周对齐。
 *
 * 只负责展示和点击，不做任何排班算术：
 * 「这天需要几段、已排几段」全部来自服务端 dayStats，前端再算一遍迟早和实际不一样。
 */
export function MonthGrid({
  data,
  month,
  canEditDay,
  onPick
}: {
  data: ShiftMatrix;
  month: string;
  canEditDay: (day: string) => boolean;
  onPick: (target: { employeeId: string; name: string; cell: ShiftCell }) => void;
}) {
  const days = data.days;
  const statOf = new Map<string, DayStat>(data.dayStats.map((item) => [item.date, item]));
  const cellOf = new Map<string, ShiftCell>();
  for (const row of data.rows) {
    for (const cell of row.cells) cellOf.set(`${row.employeeId}|${cell.businessDate}`, cell);
  }

  const restCount = (row: ShiftRow) =>
    days.filter((day) => !statOf.get(day)?.closed && !cellOf.get(`${row.employeeId}|${day}`)?.shift).length;

  return (
    <div className="table-wrap">
      <table className="tbl shift-grid month-grid" aria-label={`${monthText(month)} 班表`}>
        <thead>
          <tr>
            <th className="shift-name" rowSpan={2}>
              合作者
            </th>
            <th className="num month-rest" rowSpan={2}>
              本月休
            </th>
            {days.map((day) => {
              const stat = statOf.get(day);
              return (
                <th
                  key={day}
                  className={`shift-day ${day === data.today ? 'is-today' : ''} ${stat?.closed ? 'is-closed' : ''}`}
                >
                  <span>{weekdayText(day)}</span>
                  <small>{day.slice(5)}</small>
                </th>
              );
            })}
          </tr>
          <tr>
            {days.map((day) => {
              const stat = statOf.get(day);
              if (!stat) {
                return (
                  <th key={day} className="month-cover is-closed">
                    —
                  </th>
                );
              }
              if (stat.closed) {
                return (
                  <th key={day} className="month-cover is-closed" title="这天不排班：营业时间设了闭店，或还没配置营业时间">
                    闭店
                  </th>
                );
              }
              const gap = stat.segmentsNeeded - stat.segmentsFilled;
              const gapText = stat.gapSegments.map((item) => shiftText(item.startMin, item.endMin)).join('、');
              // 过去的日子不再提示缺口：事情已经发生，标红只会让人以为要补救
              const isPast = day < data.today;
              return (
                <th
                  key={day}
                  className={`month-cover ${gap > 0 && !isPast ? 'is-gap' : ''} ${isPast ? 'is-past' : ''}`}
                  title={
                    gap > 0
                      ? isPast
                        ? `当天这些时段没人排：${gapText}`
                        : `还缺 ${gapText}`
                      : '每个营业时段都有人'
                  }
                >
                  {stat.segmentsFilled}/{stat.segmentsNeeded}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row) => {
            const lockedLabel = row.status === 'active' ? '' : SHIFT_ROW_STATUS_LABEL[row.status] || row.status;
            return (
              <tr key={row.employeeId} className={lockedLabel ? 'is-inactive' : undefined}>
                <td className="shift-name">
                  <strong>{row.name}</strong>
                  {lockedLabel ? (
                    <span className="sub-cell">
                      <Badge tone={row.status === 'suspended' ? 'warn' : 'neutral'}>{lockedLabel}</Badge>
                    </span>
                  ) : null}
                </td>
                <td className="num">{restCount(row)}</td>
                {days.map((day) => {
                  const cell = cellOf.get(`${row.employeeId}|${day}`);
                  const stat = statOf.get(day);
                  if (!cell) {
                    return (
                      <td key={day} className={stat?.closed ? 'is-closed' : ''}>
                        <span className="shift-empty">—</span>
                      </td>
                    );
                  }
                  return (
                    <td key={day} className={`${day === data.today ? 'is-today' : ''} ${stat?.closed ? 'is-closed' : ''}`}>
                      <MonthCell
                        name={row.name}
                        cell={cell}
                        editable={canEditDay(day)}
                        lockedLabel={lockedLabel}
                        onPick={() => onPick({ employeeId: row.employeeId, name: row.name, cell })}
                      />
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function MonthCell({
  name,
  cell,
  editable,
  lockedLabel,
  onPick
}: {
  name: string;
  cell: ShiftCell;
  editable: boolean;
  /** 非在职行（暂停/结束/待审核）：只显示历史，不能点开编辑 */
  lockedLabel: string;
  onPick: () => void;
}) {
  const canEdit = editable && !lockedLabel;
  const shift = cell.shift;
  if (!shift) {
    return canEdit ? (
      <button
        type="button"
        className="shift-cell month-cell"
        onClick={onPick}
        aria-label={`${name} ${cell.businessDate} 未排班，点击排班`}
      >
        <span className="shift-empty">＋</span>
      </button>
    ) : (
      <div className="shift-cell is-static" title={lockedLabel ? `${lockedLabel}，只显示历史，不能再排班` : undefined}>
        <span className="shift-empty">—</span>
      </div>
    );
  }

  const source = SHIFT_SOURCE_LABEL[shift.source] || '';
  const body = (
    <>
      <span className="mono">{shiftClock(shift.startMin)}</span>
      <small className="month-cell-end">{shiftClock(shift.endMin)}</small>
    </>
  );
  const title = `${shiftText(shift.startMin, shift.endMin)}｜${source}${shift.note ? `｜${shift.note}` : ''}${
    lockedLabel ? `｜${lockedLabel}，只显示历史，不能再排班` : ''
  }`;

  if (!canEdit) {
    return (
      <div className={`shift-cell month-cell is-static ${shift.source === 'auto' ? 'is-auto' : ''}`} title={title}>
        {body}
      </div>
    );
  }
  return (
    <button
      type="button"
      className={`shift-cell month-cell ${shift.source === 'auto' ? 'is-auto' : ''}`}
      title={`${title}｜点击修改`}
      aria-label={`${name} ${cell.businessDate} ${shiftText(shift.startMin, shift.endMin)}（${source}），点击修改`}
      onClick={onPick}
    >
      {body}
    </button>
  );
}