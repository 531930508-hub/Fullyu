import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addDaysText,
  clockToMinutes,
  currentPosition,
  elapsedText,
  minutesText,
  monthGrid,
  monthText,
  shanghaiWallClock,
  wallClockToMs,
  weekdayText,
  weekStartText
} from './attendance';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('上海墙钟换算', () => {
  it('datetime-local 的值按北京时间解析，而不是设备本地时区', () => {
    // 2026-11-03 09:30 北京时间 = 01:30 UTC
    expect(wallClockToMs('2026-11-03T09:30')).toBe(Date.UTC(2026, 10, 3, 1, 30));
  });

  it('格式不对时返回 null，交给调用方提示，不猜一个时间出来', () => {
    expect(wallClockToMs('')).toBeNull();
    expect(wallClockToMs('2026-11-03')).toBeNull();
    expect(wallClockToMs('2026-11-03T09:30:00')).toBeNull();
  });

  it('时间戳换回墙钟后能原样解析回去（分钟精度）', () => {
    const ms = Date.UTC(2026, 10, 3, 15, 45);
    expect(wallClockToMs(shanghaiWallClock(ms))).toBe(ms);
  });

  it('跨日不会错一天：UTC 前一日 16:00 对应北京时间次日 00:00', () => {
    expect(shanghaiWallClock(Date.UTC(2026, 10, 3, 16, 0))).toBe('2026-11-04T00:00');
  });
});

describe('时长展示', () => {
  it('分钟数写成 h/m，与后端摘要同一套写法', () => {
    expect(minutesText(0)).toBe('0m');
    expect(minutesText(59)).toBe('59m');
    expect(minutesText(60)).toBe('1h00m');
    expect(minutesText(488)).toBe('8h08m');
  });

  it('负数不显示成负工时', () => {
    expect(minutesText(-30)).toBe('0m');
  });

  it('在店计时到秒，补零对齐', () => {
    expect(elapsedText(0, 1000)).toBe('00:00:01');
    expect(elapsedText(0, 3_661_000)).toBe('01:01:01');
    expect(elapsedText(1000, 500)).toBe('00:00:00');
  });
});

describe('定位', () => {
  it('浏览器没有 geolocation 时给出可执行的提示', async () => {
    vi.stubGlobal('navigator', {});
    await expect(currentPosition()).rejects.toThrow(/不支持定位/);
  });

  it('成功时只取读数，不做任何范围判断', async () => {
    vi.stubGlobal('navigator', {
      geolocation: {
        getCurrentPosition: (ok: PositionCallback) =>
          ok({ coords: { latitude: 31.23, longitude: 121.47, accuracy: 12 } } as GeolocationPosition)
      }
    });
    await expect(currentPosition()).resolves.toEqual({ lat: 31.23, lng: 121.47, accuracyM: 12 });
  });

  it('精度缺失时保留 null，交给服务端按「必须在半径内」处理', async () => {
    vi.stubGlobal('navigator', {
      geolocation: {
        getCurrentPosition: (ok: PositionCallback) =>
          ok({ coords: { latitude: 31.23, longitude: 121.47 } } as GeolocationPosition)
      }
    });
    await expect(currentPosition()).resolves.toMatchObject({ accuracyM: null });
  });

  it('权限被拒绝时翻译成店员看得懂的话', async () => {
    vi.stubGlobal('navigator', {
      geolocation: {
        getCurrentPosition: (_ok: PositionCallback, fail: PositionErrorCallback) =>
          fail({ code: 1 } as GeolocationPositionError)
      }
    });
    await expect(currentPosition()).rejects.toThrow(/定位权限被拒绝/);
  });
});

describe('班表日期', () => {
  it('加减天数跨月、跨年都按日历走', () => {
    expect(addDaysText('2026-11-14', 1)).toBe('2026-11-15');
    expect(addDaysText('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDaysText('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysText('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('周一是一周的第一天：周日要归到上一周，与后端 weekStartOf 一致', () => {
    expect(weekStartText('2026-11-14')).toBe('2026-11-09'); // 周六
    expect(weekStartText('2026-11-09')).toBe('2026-11-09'); // 周一当天
    expect(weekStartText('2026-11-15')).toBe('2026-11-09'); // 周日不另起一周
  });

  it('表头星期文案跟着日期走', () => {
    expect(weekdayText('2026-11-09')).toBe('周一');
    expect(weekdayText('2026-11-15')).toBe('周日');
  });
});

describe('班次时间换算', () => {
  it('HH:mm 换成当天分钟数', () => {
    expect(clockToMinutes('09:00')).toBe(540);
    expect(clockToMinutes('9:05')).toBe(545);
    expect(clockToMinutes('00:00')).toBe(0);
    // 24:00 是「当天结束」，班表里合法
    expect(clockToMinutes('24:00')).toBe(1440);
  });

  it('非法值返回 null，交给界面提示而不是猜一个时间', () => {
    expect(clockToMinutes('')).toBeNull();
    expect(clockToMinutes('24:30')).toBeNull();
    expect(clockToMinutes('25:00')).toBeNull();
    expect(clockToMinutes('09:60')).toBeNull();
  });

  it('monthGrid：按整周对齐，周一起头，含相邻月补位', () => {
    const weeks = monthGrid('2026-12');
    expect(weeks.length).toBe(5);
    // 2026-12-01 是周二，所以第一周从 11-30（周一）起
    expect(weeks[0][0]).toBe('2026-11-30');
    for (const week of weeks) expect(week.length).toBe(7);
    const flat = weeks.flat();
    expect(flat).toContain('2026-12-01');
    expect(flat).toContain('2026-12-31');
    // 最后一周补齐到 2027-01-03（周日）
    expect(flat[flat.length - 1]).toBe('2027-01-03');
  });

  it('monthGrid：2 月 1 日正好周一、28 天时不出第 5 周', () => {
    expect(monthGrid('2027-02')).toEqual([
      ['2027-02-01', '2027-02-02', '2027-02-03', '2027-02-04', '2027-02-05', '2027-02-06', '2027-02-07'],
      ['2027-02-08', '2027-02-09', '2027-02-10', '2027-02-11', '2027-02-12', '2027-02-13', '2027-02-14'],
      ['2027-02-15', '2027-02-16', '2027-02-17', '2027-02-18', '2027-02-19', '2027-02-20', '2027-02-21'],
      ['2027-02-22', '2027-02-23', '2027-02-24', '2027-02-25', '2027-02-26', '2027-02-27', '2027-02-28']
    ]);
  });

  it('monthText：中文年月', () => {
    expect(monthText('2026-12')).toBe('2026 年 12 月');
    expect(monthText('2026-01')).toBe('2026 年 1 月');
  });
});
