import { fromLocalInput, isoDate, shiftMonth, toLocalInput } from './format';

describe('isoDate', () => {
  it('แปลงวันที่ตามเวลาเครื่องเป็น yyyy-mm-dd', () => {
    expect(isoDate(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(isoDate(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
  });
});

describe('shiftMonth', () => {
  it('เลื่อนเดือนในรูปแบบ yyyy-mm ข้ามปีได้', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-05', 0)).toBe('2026-05');
  });
});

describe('toLocalInput / fromLocalInput', () => {
  it('แปลง ISO เป็นค่า datetime-local ตามเวลาเครื่อง และแปลงกลับได้ค่าเดิม', () => {
    const local = new Date(2026, 6, 29, 9, 5);
    expect(toLocalInput(local.toISOString())).toBe('2026-07-29T09:05');
    expect(fromLocalInput('2026-07-29T09:05')).toBe(local.toISOString());
  });

  it('ค่าว่าง', () => {
    expect(toLocalInput(null)).toBe('');
    expect(fromLocalInput('')).toBeNull();
  });
});
