import { Component, OnInit, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { map } from 'rxjs';
import { errorMessage } from '../../core/api/api-error';
import { todayIso } from '../../core/util/format';
import { MoneyPipe } from '../../core/util/money';
import { CustomerPicker, Lookups } from '../../shared/lookups';
import { ProjectRow, ProjectsApi } from '../projects/projects.api';
import { SURVEY_METHOD, Survey, SurveySave, ServiceApi, TICKET_CATEGORY, TICKET_CHANNEL, TICKET_PRIORITY, Ticket, TicketSave } from './service.api';

/** แปลง ISO → ค่าใน input datetime-local (เวลาเครื่อง) */
export function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function fromLocalInput(v: string): string | null {
  return v ? new Date(v).toISOString() : null;
}

// ======================================================================= รับแจ้งซ่อม

@Component({
  selector: 'app-ticket-dialog',
  imports: [FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, CustomerPicker],
  templateUrl: './ticket-dialog.html',
  styleUrl: './ticket-dialog.scss',
})
export class TicketDialog {
  private readonly api = inject(ServiceApi);
  private readonly ref = inject(MatDialogRef<TicketDialog, Ticket>);
  readonly t = inject<Ticket | null>(MAT_DIALOG_DATA);
  readonly projects = toSignal(inject(ProjectsApi).list({ page: 0, size: 200 }).pipe(map((r) => r.items.filter((p) => p.status !== 'cancelled'))), {
    initialValue: [] as ProjectRow[],
  });
  readonly categories = Object.entries(TICKET_CATEGORY);
  readonly priorities = Object.entries(TICKET_PRIORITY);
  readonly channels = Object.entries(TICKET_CHANNEL);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  reportedAt = toLocalInput(this.t?.reportedAt ?? new Date().toISOString());
  m: TicketSave = {
    projectId: this.t?.projectId ?? null,
    customerId: this.t?.customerId ?? null,
    title: this.t?.title ?? '',
    description: this.t?.description ?? null,
    category: this.t?.category ?? 'other',
    priority: this.t?.priority ?? 'normal',
    channel: this.t?.channel ?? 'phone',
    reporterName: this.t?.reporterName ?? null,
    reporterPhone: this.t?.reporterPhone ?? null,
    siteAddress: this.t?.siteAddress ?? null,
    reportedAt: null,
  };

  onProject(): void {
    const p = this.projects().find((x) => x.id === this.m.projectId);
    if (p) {
      this.m.customerId = p.customerId;
      this.m.reporterName ||= p.customerName;
    }
  }

  save(): void {
    this.busy.set(true);
    this.error.set(null);
    this.api.save(this.t?.id ?? null, { ...this.m, reportedAt: fromLocalInput(this.reportedAt) }).subscribe({
      next: (r) => this.ref.close(r),
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }
}

// ======================================================================= นัดหมาย

@Component({
  selector: 'app-schedule-dialog',
  imports: [FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule],
  templateUrl: './schedule-dialog.html',
  styleUrl: './schedule-dialog.scss',
})
export class ScheduleDialog {
  private readonly api = inject(ServiceApi);
  private readonly ref = inject(MatDialogRef<ScheduleDialog, Ticket>);
  readonly users = toSignal(inject(Lookups).users(), { initialValue: [] });
  readonly t = inject<Ticket>(MAT_DIALOG_DATA);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  assigneeId: string | null = this.t.assigneeId;
  at = toLocalInput(this.t.appointmentAt);
  note = '';

  save(): void {
    this.busy.set(true);
    this.api.schedule(this.t.id, { assigneeId: this.assigneeId, appointmentAt: fromLocalInput(this.at), note: this.note || null }).subscribe({
      next: (r) => this.ref.close(r),
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }
}

// ======================================================================= ซ่อมเสร็จ

@Component({
  selector: 'app-resolve-dialog',
  imports: [FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatButtonModule, MoneyPipe],
  templateUrl: './resolve-dialog.html',
  styleUrl: './resolve-dialog.scss',
})
export class ResolveDialog {
  private readonly api = inject(ServiceApi);
  private readonly ref = inject(MatDialogRef<ResolveDialog, Ticket>);
  readonly t = inject<Ticket>(MAT_DIALOG_DATA);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  m = { resolution: this.t.resolution ?? '', laborCost: this.t.laborCost || 0, materialCost: this.t.materialCost || 0, chargeAmount: this.t.chargeAmount || 0 };

  save(): void {
    this.busy.set(true);
    this.api
      .resolve(this.t.id, { resolution: this.m.resolution, laborCost: Number(this.m.laborCost) || 0, materialCost: Number(this.m.materialCost) || 0, chargeAmount: this.t.inWarranty ? 0 : Number(this.m.chargeAmount) || 0 })
      .subscribe({
        next: (r) => this.ref.close(r),
        error: (e) => {
          this.busy.set(false);
          this.error.set(errorMessage(e));
        },
      });
  }
}

// ======================================================================= ความพึงพอใจ

@Component({
  selector: 'app-survey-dialog',
  imports: [FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MatButtonToggleModule, MatIconModule, CustomerPicker],
  templateUrl: './survey-dialog.html',
  styleUrl: './survey-dialog.scss',
})
export class SurveyDialog implements OnInit {
  private readonly api = inject(ServiceApi);
  private readonly projectsApi = inject(ProjectsApi);
  private readonly ref = inject(MatDialogRef<SurveyDialog, Survey>);
  readonly data = inject<{ projectId?: string; ticketId?: string; customerId?: string; label?: string } | null>(MAT_DIALOG_DATA);
  readonly projects = signal<ProjectRow[]>([]);
  readonly methods = Object.entries(SURVEY_METHOD);
  readonly today = todayIso();
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly questions: { key: 'quality' | 'timeliness' | 'communication' | 'cleanliness' | 'overall'; label: string }[] = [
    { key: 'quality', label: 'คุณภาพงาน' },
    { key: 'timeliness', label: 'ตรงต่อเวลา' },
    { key: 'communication', label: 'การสื่อสาร/ประสานงาน' },
    { key: 'cleanliness', label: 'ความสะอาดเรียบร้อย' },
    { key: 'overall', label: 'ความพึงพอใจโดยรวม' },
  ];
  m: SurveySave = {
    customerId: this.data?.customerId ?? null,
    projectId: this.data?.projectId ?? null,
    ticketId: this.data?.ticketId ?? null,
    surveyDate: todayIso(),
    method: 'phone',
    respondent: null,
    quality: null,
    timeliness: null,
    communication: null,
    cleanliness: null,
    overall: null,
    recommend: null,
    comment: null,
  };

  ngOnInit(): void {
    if (!this.data?.label) this.projectsApi.list({ page: 0, size: 200 }).subscribe((r) => this.projects.set(r.items));
  }

  save(): void {
    this.busy.set(true);
    this.api.addSurvey(this.m).subscribe({
      next: (r) => this.ref.close(r),
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }
}
