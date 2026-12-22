import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';

/** แสดงรหัสผ่านชั่วคราวครั้งเดียว ให้ผู้ดูแลส่งต่อพนักงานทางช่องทางที่ปลอดภัย */
@Component({
  selector: 'app-temp-password-dialog',
  imports: [MatDialogModule, MatButtonModule],
  templateUrl: './temp-password-dialog.html',
  styleUrl: './temp-password-dialog.scss',
})
export class TempPasswordDialog {
  readonly data = inject<{ name: string; password: string }>(MAT_DIALOG_DATA);
  readonly copied = signal(false);

  copy(): void {
    navigator.clipboard?.writeText(this.data.password).then(() => this.copied.set(true));
  }
}
