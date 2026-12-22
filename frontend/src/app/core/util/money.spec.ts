import { bahtText, lineAmount, percentOf, round2, sumOf } from './money';

describe('bahtText', () => {
  it('อ่านตัวเลขตามตัวอย่างใบเสนอราคาของบริษัท', () => {
    expect(bahtText(911100)).toBe('เก้าแสนหนึ่งหมื่นหนึ่งพันหนึ่งร้อยบาทถ้วน');
  });

  it('เอ็ด ยี่ และสตางค์', () => {
    expect(bahtText(21)).toBe('ยี่สิบเอ็ดบาทถ้วน');
    expect(bahtText(11)).toBe('สิบเอ็ดบาทถ้วน');
    expect(bahtText(101)).toBe('หนึ่งร้อยเอ็ดบาทถ้วน');
    expect(bahtText(1)).toBe('หนึ่งบาทถ้วน');
    expect(bahtText(10)).toBe('สิบบาทถ้วน');
    expect(bahtText(1234.5)).toBe('หนึ่งพันสองร้อยสามสิบสี่บาทห้าสิบสตางค์');
    expect(bahtText(0.25)).toBe('ยี่สิบห้าสตางค์');
  });

  it('หลักล้าน', () => {
    expect(bahtText(1_000_000)).toBe('หนึ่งล้านบาทถ้วน');
    expect(bahtText(21_000_001)).toBe('ยี่สิบเอ็ดล้านหนึ่งบาทถ้วน');
    expect(bahtText(911205.82)).toBe('เก้าแสนหนึ่งหมื่นหนึ่งพันสองร้อยห้าบาทแปดสิบสองสตางค์');
  });

  it('round2 แบบ HALF_UP', () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(84392.22)).toBe(84392.22);
  });
});

describe('percentOf', () => {
  it('คิดเปอร์เซ็นต์แล้วปัด 2 ตำแหน่งแบบ HALF_UP', () => {
    expect(percentOf(1000, 7)).toBe(70);
    expect(percentOf(333.33, 3)).toBe(10);
    expect(percentOf(100.5, 1)).toBe(1.01);
  });

  it('ร้อยละ 0 ได้ 0', () => {
    expect(percentOf(1234.56, 0)).toBe(0);
  });
});

describe('lineAmount', () => {
  it('จำนวน × ราคาต่อหน่วย ปัด 2 ตำแหน่ง', () => {
    expect(lineAmount(3, 33.335)).toBe(100.01);
  });

  it('รับค่าจากช่องกรอก (string, ว่าง, null) เป็น 0 เมื่อไม่ใช่ตัวเลข', () => {
    expect(lineAmount('2', '10.5')).toBe(21);
    expect(lineAmount('', 10)).toBe(0);
    expect(lineAmount(5, null)).toBe(0);
    expect(lineAmount('abc', 10)).toBe(0);
  });
});

describe('sumOf', () => {
  it('รวมค่าที่ได้จากแต่ละรายการแล้วปัด 2 ตำแหน่ง', () => {
    expect(sumOf([{ a: 0.1 }, { a: 0.2 }], (x) => x.a)).toBe(0.3);
  });

  it('รายการว่างได้ 0', () => {
    expect(sumOf([] as number[], (x) => x)).toBe(0);
  });
});
