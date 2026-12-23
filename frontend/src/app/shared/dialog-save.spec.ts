import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { MatDialogRef } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
import { closeOnSave } from './dialog-save';

function fakeRef() {
  const closed: unknown[] = [];
  const ref = { close: (r: unknown) => closed.push(r) } as unknown as MatDialogRef<unknown, string>;
  return { ref, closed };
}

describe('closeOnSave', () => {
  it('บันทึกสำเร็จ: ปิด dialog พร้อมผลลัพธ์', () => {
    const { ref, closed } = fakeRef();
    const busy = signal(true);
    const error = signal<string | null>(null);
    of('saved').subscribe(closeOnSave(ref, busy, error));
    expect(closed).toEqual(['saved']);
  });

  it('บันทึกไม่สำเร็จ: ไม่ปิด dialog หยุด busy และแสดงข้อความจาก backend', () => {
    const { ref, closed } = fakeRef();
    const busy = signal(true);
    const error = signal<string | null>(null);
    const err = new HttpErrorResponse({ status: 400, error: { code: 'bad', message: 'ข้อมูลไม่ถูกต้อง' } });
    throwError(() => err).subscribe(closeOnSave(ref, busy, error));
    expect(closed).toEqual([]);
    expect(busy()).toBe(false);
    expect(error()).toBe('ข้อมูลไม่ถูกต้อง');
  });
});
