import { Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { errorMessage } from '../../core/api/api-error';
import { todayIso } from '../../core/util/format';
import { AttachmentPanel } from '../../shared/attachment-panel';
import { Lookups } from '../../shared/lookups';
import {
  ISSUE_STATUS,
  Issue,
  ProjectsApi,
  PUNCH_STATUS,
  Punch,
  Qc,
  QcItem,
  QcTemplate,
  SAFETY_KIND,
  SEVERITY,
  Safety,
  Task,
} from './projects.api';

interface Base<T> {
  projectId: string;
  item: T | null;
  canEdit: boolean;
}

const SHARED = [FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MatIconModule];
const STYLES = `
  .content { width: min(620px, 88vw); }
  .full { display: block; width: 100%; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; column-gap: 12px; }
  @media (max-width: 560px) { .grid { grid-template-columns: 1fr; } }
  .err { color: var(--ktt-danger); margin: 0 0 12px; }
  h3 { margin: 12px 0 8px; }
`;

abstract class RecordDialog<T extends { id: string }> {
  protected readonly api = inject(ProjectsApi);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  abstract readonly kind: 'issues' | 'punch' | 'qc' | 'safety';
  abstract readonly ref: MatDialogRef<unknown, T | 'deleted'>;
  abstract readonly data: Base<T>;

  protected submit(body: unknown): void {
    this.busy.set(true);
    this.error.set(null);
    this.api.saveRecord<T>(this.data.projectId, this.kind, this.data.item?.id ?? null, body).subscribe({
      next: (r) => this.ref.close(r),
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }

  remove(): void {
    if (!this.data.item || !confirm('ลบรายการนี้')) return;
    this.api.deleteRecord(this.data.projectId, this.kind, this.data.item.id).subscribe({
      next: () => this.ref.close('deleted'),
      error: (e) => this.error.set(errorMessage(e)),
    });
  }
}

// ======================================================================= ปัญหา / ความเสี่ยง

@Component({
  selector: 'app-issue-dialog',
  imports: [...SHARED, AttachmentPanel],
  templateUrl: './issue-dialog.html',
  styles: STYLES,
})
export class IssueDialog extends RecordDialog<Issue> {
  readonly kind = 'issues' as const;
  readonly ref = inject(MatDialogRef<IssueDialog, Issue | 'deleted'>);
  readonly data = inject<Base<Issue> & { kindDefault?: 'issue' | 'risk' }>(MAT_DIALOG_DATA);
  readonly users = toSignal(inject(Lookups).users(), { initialValue: [] });
  readonly severities = Object.entries(SEVERITY);
  readonly statuses = Object.entries(ISSUE_STATUS);
  readonly m = {
    kind: this.data.item?.kind ?? this.data.kindDefault ?? 'issue',
    title: this.data.item?.title ?? '',
    description: this.data.item?.description ?? '',
    severity: this.data.item?.severity ?? 'medium',
    likelihood: this.data.item?.likelihood ?? 'medium',
    status: this.data.item?.status ?? 'open',
    ownerId: this.data.item?.ownerId ?? (null as string | null),
    dueDate: this.data.item?.dueDate ?? '',
    resolution: this.data.item?.resolution ?? '',
  };

  save(): void {
    this.submit({ ...this.m, likelihood: this.m.kind === 'risk' ? this.m.likelihood : null, dueDate: this.m.dueDate || null });
  }
}

// ======================================================================= Punch list

@Component({
  selector: 'app-punch-dialog',
  imports: [...SHARED, AttachmentPanel],
  templateUrl: './punch-dialog.html',
  styles: STYLES,
})
export class PunchDialog extends RecordDialog<Punch> {
  readonly kind = 'punch' as const;
  readonly ref = inject(MatDialogRef<PunchDialog, Punch | 'deleted'>);
  readonly data = inject<Base<Punch>>(MAT_DIALOG_DATA);
  readonly statuses = Object.entries(PUNCH_STATUS);
  readonly m = {
    location: this.data.item?.location ?? '',
    description: this.data.item?.description ?? '',
    responsible: this.data.item?.responsible ?? '',
    dueDate: this.data.item?.dueDate ?? '',
    status: this.data.item?.status ?? 'open',
  };

  save(): void {
    this.submit({ ...this.m, dueDate: this.m.dueDate || null });
  }
}

// ======================================================================= QC

@Component({
  selector: 'app-qc-dialog',
  imports: [...SHARED, MatButtonToggleModule, AttachmentPanel],
  templateUrl: './qc-dialog.html',
  styles:
    STYLES +
    `
    .checks { padding-left: 20px; margin: 4px 0 8px; }
    .checks li { margin-bottom: 8px; }
    .row { display: flex; gap: 8px; align-items: center; }
    .text, .note { flex: 1; height: 32px; padding: 0 8px; border: 1px solid var(--ktt-line); border-radius: 4px; font: inherit; }
    .note { width: 100%; margin-top: 4px; box-sizing: border-box; }
    @media (max-width: 560px) { .row { flex-wrap: wrap; } .text { flex-basis: 100%; } }
  `,
})
export class QcDialog extends RecordDialog<Qc> {
  readonly kind = 'qc' as const;
  readonly ref = inject(MatDialogRef<QcDialog, Qc | 'deleted'>);
  readonly data = inject<Base<Qc> & { templates: QcTemplate[]; tasks: Task[] }>(MAT_DIALOG_DATA);
  readonly m = {
    title: this.data.item?.title ?? '',
    inspectedOn: this.data.item?.inspectedOn ?? todayIso(),
    taskId: this.data.item?.taskId ?? (null as string | null),
    items: (this.data.item?.items ?? []).map((i) => ({ ...i })) as QcItem[],
    notes: this.data.item?.notes ?? '',
  };

  useTemplate(t: QcTemplate): void {
    if (!this.m.title) this.m.title = t.name;
    this.m.items = t.items.map((text) => ({ text, result: null, note: null }));
  }

  save(): void {
    const items = this.m.items.filter((i) => i.text.trim());
    this.submit({ ...this.m, items, inspectorId: null });
  }
}

// ======================================================================= ความปลอดภัย

@Component({
  selector: 'app-safety-dialog',
  imports: [...SHARED, AttachmentPanel],
  templateUrl: './safety-dialog.html',
  styles: STYLES,
})
export class SafetyDialog extends RecordDialog<Safety> {
  readonly kind = 'safety' as const;
  readonly ref = inject(MatDialogRef<SafetyDialog, Safety | 'deleted'>);
  readonly data = inject<Base<Safety>>(MAT_DIALOG_DATA);
  readonly kinds = Object.entries(SAFETY_KIND);
  readonly m = {
    kind: this.data.item?.kind ?? 'toolbox',
    logDate: this.data.item?.logDate ?? todayIso(),
    title: this.data.item?.title ?? '',
    detail: this.data.item?.detail ?? '',
    peopleCount: this.data.item?.peopleCount ?? (null as number | null),
    injuredCount: this.data.item?.injuredCount ?? 0,
    severity: this.data.item?.severity ?? 'low',
    correctiveAction: this.data.item?.correctiveAction ?? '',
    status: this.data.item?.status ?? 'open',
  };

  save(): void {
    this.submit({ ...this.m, injuredCount: Number(this.m.injuredCount) || 0 });
  }
}
