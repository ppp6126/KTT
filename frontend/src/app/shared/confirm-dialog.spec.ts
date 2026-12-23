import { MatDialog } from '@angular/material/dialog';
import { Observable, of } from 'rxjs';
import { confirmThen } from './confirm-dialog';

function dialogClosingWith(result: boolean | undefined): MatDialog {
  return { open: () => ({ afterClosed: () => of(result) }) } as unknown as MatDialog;
}

const data = { title: 'ลบ', message: 'ลบรายการนี้', confirmText: 'ลบ', danger: true };

describe('confirmThen', () => {
  it('ทำงานต่อและส่งผลลัพธ์ของงานออกมาเมื่อผู้ใช้กดยืนยัน', () => {
    const results: string[] = [];
    confirmThen(dialogClosingWith(true), data, () => of('done')).subscribe((r) => results.push(r));
    expect(results).toEqual(['done']);
  });

  it('ไม่เรียกงานเลยเมื่อผู้ใช้กดยกเลิกหรือปิดหน้าต่าง', () => {
    let calls = 0;
    const action = (): Observable<string> => {
      calls++;
      return of('done');
    };
    confirmThen(dialogClosingWith(false), data, action).subscribe();
    confirmThen(dialogClosingWith(undefined), data, action).subscribe();
    expect(calls).toBe(0);
  });
});
