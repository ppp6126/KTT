import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { errorMessage } from '../../core/api/api-error';
import { RoleDto, UserRow, UsersApi } from './users.api';

export interface UserDialogData {
  user: UserRow | null;
  roles: RoleDto[];
}

export type UserDialogResult = { saved: UserRow; temporaryPassword?: string };

@Component({
  selector: 'app-user-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatButtonModule,
  ],
  templateUrl: './user-dialog.html',
  styleUrl: './user-dialog.scss',
})
export class UserDialog {
  readonly data = inject<UserDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<UserDialog, UserDialogResult>);
  private readonly api = inject(UsersApi);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  readonly form = inject(FormBuilder).nonNullable.group({
    email: [{ value: this.data.user?.email ?? '', disabled: !!this.data.user }, [Validators.required, Validators.email]],
    name: [this.data.user?.name ?? '', Validators.required],
    phone: [this.data.user?.phone ?? ''],
    roleId: [this.data.user?.roleId ?? '', Validators.required],
    temporaryPassword: [''],
    active: [this.data.user?.active ?? true],
  });

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    this.busy.set(true);
    this.error.set(null);
    const done = {
      error: (e: unknown) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    };
    if (this.data.user) {
      this.api
        .update(this.data.user.id, { name: v.name, phone: v.phone || null, roleId: v.roleId, active: v.active })
        .subscribe({ ...done, next: (saved) => this.ref.close({ saved }) });
    } else {
      this.api
        .create({
          email: v.email,
          name: v.name,
          phone: v.phone || null,
          roleId: v.roleId,
          temporaryPassword: v.temporaryPassword || null,
        })
        .subscribe({ ...done, next: (r) => this.ref.close({ saved: r.user, temporaryPassword: r.temporaryPassword }) });
    }
  }
}
