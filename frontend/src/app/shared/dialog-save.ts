import { WritableSignal } from '@angular/core';
import { MatDialogRef } from '@angular/material/dialog';
import { Observer } from 'rxjs';
import { errorMessage } from '../core/api/api-error';

/**
 * observer ของปุ่มบันทึกใน dialog: สำเร็จปิด dialog พร้อมผลลัพธ์
 * ไม่สำเร็จหยุดสถานะ busy และแสดงข้อความ error ใน dialog (dialog ยังเปิดอยู่ให้แก้แล้วลองใหม่)
 */
export function closeOnSave<T>(
  ref: MatDialogRef<unknown, T>,
  busy: WritableSignal<boolean>,
  error: WritableSignal<string | null>,
): Partial<Observer<T>> {
  return {
    next: (result) => ref.close(result),
    error: (e) => {
      busy.set(false);
      error.set(errorMessage(e));
    },
  };
}
