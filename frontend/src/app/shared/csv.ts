const FORMULA_START = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^[+-]?\d+(\.\d+)?$/;

/**
 * ช่อง CSV หนึ่งช่อง (RFC 4180) พร้อมกัน CSV/formula injection:
 * ข้อความที่ขึ้นต้นด้วย = + - @ tab หรือ CR ถูกเติม ' นำหน้า เพื่อให้ Excel แสดงเป็นข้อความ (ตัวเลขจริง เช่น -150.25 ไม่แตะ)
 */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (typeof v === 'string' && FORMULA_START.test(s) && !PLAIN_NUMBER.test(s)) {
    s = "'" + s;
  }
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
