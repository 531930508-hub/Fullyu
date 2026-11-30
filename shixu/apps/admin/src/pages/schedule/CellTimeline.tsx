import React from 'react';
import { shiftClock, shiftText } from '../../lib/attendance';

/**
 * 一次看全店当天的时间轴：每人一条横棒。
 *
 * 故意允许棒子重叠——重叠正是店长要看的东西（交接有没有空档、是不是三个人挤在中午）。
 * 这里不判断「对不对」，只把事情摆出来。
 */
export function CellTimeline({
  people,
  date,
  hours
}: {
  people: Array<{ employeeId: string; name: string; shift: { startMin: number; endMin: number } | null }>;
  date: string;
  hours: { openMin: number; closeMin: number } | null;
}) {
  const openMin = hours ? hours.openMin : 0;
  const closeMin = hours ? hours.closeMin : 1440;
  const span = Math.max(60, closeMin - openMin);
  const axis = [openMin, openMin + Math.round(span / 2), closeMin];

  return (
    <div className="cell-timeline">
      <div className="cell-timeline-head">
        <span className="muted small">{date} 全店班次</span>
        {hours ? null : <span className="muted small">这家店还没配置营业时间</span>}
      </div>
      <div className="cell-timeline-axis" aria-hidden="true">
        {axis.map((minute) => (
          <span key={minute}>{shiftClock(minute)}</span>
        ))}
      </div>
      {people.map((person) => {
        const shift = person.shift;
        const left = shift ? ((Math.max(shift.startMin, openMin) - openMin) / span) * 100 : 0;
        const width = shift
          ? ((Math.min(shift.endMin, closeMin) - Math.max(shift.startMin, openMin)) / span) * 100
          : 0;
        return (
          <div key={person.employeeId} className="cell-timeline-row">
            <span className="cell-timeline-name">{person.name}</span>
            <div className="cell-timeline-track">
              {shift ? (
                <span
                  className="cell-timeline-bar"
                  style={{ left: `${Math.max(0, Math.min(100, left))}%`, width: `${Math.max(2, Math.min(100, width))}%` }}
                  title={`${person.name} ${shiftText(shift.startMin, shift.endMin)}`}
                >
                  {shiftClock(shift.startMin)}–{shiftClock(shift.endMin)}
                </span>
              ) : (
                <span className="cell-timeline-idle">未排班</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}