import { HttpParams } from '@angular/common/http';

export type QueryValue = string | number | boolean | null | undefined;

/**
 * สร้าง HttpParams จากตัวกรอง ใส่ตามลำดับ key และข้ามค่าที่ไม่ได้กรอก
 * (undefined, null, '' และ false) ตัวเลขใส่เสมอแม้เป็น 0 เช่น page=0
 */
export function queryParams(values: Record<string, QueryValue>): HttpParams {
  let params = new HttpParams();
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === null || value === '' || value === false) continue;
    params = params.set(key, value);
  }
  return params;
}
