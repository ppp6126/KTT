import { Component, inject, signal } from '@angular/core';
import { FormArray, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { toSignal } from '@angular/core/rxjs-interop';
import { errorMessage } from '../../core/api/api-error';
import { Perm } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { CustomerPicker, Lookups } from '../../shared/lookups';
import { PROJECT_STATUS, Project, ProjectSave, ProjectsApi } from './projects.api';

/** สร้าง/แก้ไขโครงการ: ข้อมูลหลัก วันตามแผน ทีมงาน */
@Component({
  selector: 'app-project-dialog',
  imports: [ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MatIconModule, CustomerPicker],
  templateUrl: './project-dialog.html',
  styleUrl: './project-dialog.scss',
})
export class ProjectDialog {
  private readonly api = inject(ProjectsApi);
  private readonly fb = inject(FormBuilder);
  private readonly ref = inject(MatDialogRef<ProjectDialog, Project>);
  readonly data = inject<Project | null>(MAT_DIALOG_DATA);
  readonly users = toSignal(inject(Lookups).users(), { initialValue: [] });
  readonly canCost = inject(AuthService).can(Perm.COST_VIEW);
  readonly statuses = Object.entries(PROJECT_STATUS);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  readonly members = this.fb.array(
    (this.data?.members ?? []).map((m) => this.memberGroup(m.userId, m.roleLabel)),
  ) as FormArray;

  readonly form = this.fb.group({
    name: [this.data?.name ?? '', [Validators.required, Validators.maxLength(255)]],
    customerId: [this.data?.customerId ?? '', Validators.required],
    siteAddress: [this.data?.siteAddress ?? ''],
    status: [this.data?.status ?? 'planning'],
    plannedStart: [this.data?.plannedStart ?? ''],
    plannedEnd: [this.data?.plannedEnd ?? ''],
    actualStart: [this.data?.actualStart ?? ''],
    actualEnd: [this.data?.actualEnd ?? ''],
    managerId: [this.data?.managerId ?? (null as string | null)],
    foremanId: [this.data?.foremanId ?? (null as string | null)],
    budgetCost: [this.data?.budgetCost ?? (null as number | null)],
    notes: [this.data?.notes ?? ''],
    members: this.members,
  });

  private memberGroup(userId: string | null, roleLabel: string | null) {
    return this.fb.group({ userId: [userId, Validators.required], roleLabel: [roleLabel ?? ''] });
  }

  addMember(): void {
    this.members.push(this.memberGroup(null, ''));
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set(this.form.controls.customerId.invalid ? 'กรุณาเลือกลูกค้าจากรายการ' : 'กรุณากรอกข้อมูลให้ครบ');
      return;
    }
    const v = this.form.getRawValue();
    const body: ProjectSave = {
      name: v.name!.trim(),
      customerId: v.customerId!,
      siteAddress: v.siteAddress || null,
      status: v.status as ProjectSave['status'],
      plannedStart: v.plannedStart || null,
      plannedEnd: v.plannedEnd || null,
      actualStart: v.actualStart || null,
      actualEnd: v.actualEnd || null,
      managerId: v.managerId,
      foremanId: v.foremanId,
      budgetCost: v.budgetCost === null || (v.budgetCost as unknown) === '' ? null : Number(v.budgetCost),
      notes: v.notes || null,
      members: (v.members as { userId: string; roleLabel: string }[])
        .filter((m) => m.userId)
        .map((m) => ({ userId: m.userId, roleLabel: m.roleLabel || null })),
    };
    this.busy.set(true);
    this.error.set(null);
    (this.data ? this.api.update(this.data.id, body) : this.api.create(body)).subscribe({
      next: (p) => this.ref.close(p),
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }
}
