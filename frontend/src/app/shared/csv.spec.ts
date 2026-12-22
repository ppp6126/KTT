import { csvCell } from './csv';

describe('csvCell (กัน CSV/formula injection)', () => {
  it('เติม \' หน้าข้อความที่ขึ้นต้นด้วย = + - @ tab CR', () => {
    expect(csvCell('=1+1')).toBe("'=1+1");
    expect(csvCell('+cmd')).toBe("'+cmd");
    expect(csvCell('-2+3')).toBe("'-2+3");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('\tx')).toBe("'\tx");
    expect(csvCell('\rx')).toBe("\"'\rx\"");
  });

  it('ไม่แตะตัวเลขจริงและข้อความปกติ', () => {
    expect(csvCell(-150.25)).toBe('-150.25');
    expect(csvCell('-150.25')).toBe('-150.25');
    expect(csvCell(3)).toBe('3');
    expect(csvCell('บริษัท ทดสอบ')).toBe('บริษัท ทดสอบ');
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
  });

  it('ยังครอบด้วย " เมื่อมี , " หรือขึ้นบรรทัด', () => {
    expect(csvCell('=HYPERLINK("x","y")')).toBe('"\'=HYPERLINK(""x"",""y"")"');
    expect(csvCell('a,b')).toBe('"a,b"');
  });
});
