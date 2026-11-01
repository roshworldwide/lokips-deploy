import { describe, it, expect } from 'vitest';
import { studyActive } from '../src/lib/settings.js';

// 2026-11-02 is a Monday. Asia/Kolkata is UTC+5:30.
const at = (iso: string) => Date.parse(iso);
const weekdays = { 'study.schedule_on': true, 'study.days': [1, 2, 3, 4, 5], 'study.from': '09:00', 'study.to': '17:00' };

describe('studyActive', () => {
  it('is off with nothing set', () => {
    expect(studyActive({}, null, at('2026-11-02T10:00:00Z'))).toBe(false);
  });

  it('Start now holds until the time, or forever', () => {
    const now = at('2026-11-02T10:00:00Z');
    expect(studyActive({ 'study.manual_until': '2026-11-02T11:00:00Z' }, null, now)).toBe(true);
    expect(studyActive({ 'study.manual_until': '2026-11-02T09:00:00Z' }, null, now)).toBe(false);
    expect(studyActive({ 'study.manual_until': 'forever' }, null, now)).toBe(true);
  });

  it('follows the schedule in the account time zone', () => {
    // 04:00Z is 09:30 in Kolkata, a Monday: inside the hours. 12:00Z is 17:30: outside.
    expect(studyActive(weekdays, 'Asia/Kolkata', at('2026-11-02T04:00:00Z'))).toBe(true);
    expect(studyActive(weekdays, 'Asia/Kolkata', at('2026-11-02T12:00:00Z'))).toBe(false);
    // Saturday is not a study day.
    expect(studyActive(weekdays, 'Asia/Kolkata', at('2026-11-07T04:00:00Z'))).toBe(false);
  });

  it('End now inside a period (skip_until) turns it off until then', () => {
    const v = { ...weekdays, 'study.skip_until': '2026-11-02T06:00:00Z' };
    expect(studyActive(v, 'Asia/Kolkata', at('2026-11-02T04:00:00Z'))).toBe(false);
    expect(studyActive(v, 'Asia/Kolkata', at('2026-11-02T06:30:00Z'))).toBe(true);
  });

  it('runs past midnight when To is earlier than From', () => {
    const night = { 'study.schedule_on': true, 'study.days': [1], 'study.from': '22:00', 'study.to': '01:00' };
    expect(studyActive(night, 'UTC', at('2026-11-02T23:00:00Z'))).toBe(true); // Monday 23:00
    expect(studyActive(night, 'UTC', at('2026-11-03T00:30:00Z'))).toBe(true); // Tuesday 00:30, Monday's period
    expect(studyActive(night, 'UTC', at('2026-11-03T23:00:00Z'))).toBe(false); // Tuesday is not selected
  });
});
