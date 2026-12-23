import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Observable } from 'rxjs';

export interface PromptData {
  title: string;
  message?: string;
  label: string;
  confirmText: string;
  required?: boolean;
  value?: string;
  multiline?: boolean;
}

/** ถามข้อความหนึ่งช่อง เช่น เหตุผลที่ไม่ได้งาน, ชื่อสำเนา */
@Component({
  selector: 'app-prompt-dialog',
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule],
  templateUrl: './prompt-dialog.html',
  styleUrl: './prompt-dialog.scss',
})
export class PromptDialog {
  readonly data = inject<PromptData>(MAT_DIALOG_DATA);
  readonly ref = inject(MatDialogRef<PromptDialog, string>);
  value = this.data.value ?? '';
}

export function prompt(dialog: MatDialog, data: PromptData): Observable<string | undefined> {
  return dialog.open(PromptDialog, { data }).afterClosed();
}
