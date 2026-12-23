import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ThDatePipe } from '../../core/util/format';
import { Notify } from '../../shared/notify.service';
import {
  DAILY_STATUS,
  DailyReportRow,
  ISSUE_STATUS,
  Issue,
  ProjectsApi,
  PUNCH_STATUS,
  Punch,
  QC_RESULT,
  Qc,
  QcTemplate,
  SAFETY_KIND,
  SEVERITY,
  Safety,
  Task,
  WEATHER,
} from './projects.api';
import { IssueDialog, PunchDialog, QcDialog, SafetyDialog } from './site-dialogs';

const TABLE = `
  .head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
  .grow { flex: 1; }
  .t { width: 100%; border-collapse: collapse; }
  .t th, .t td { padding: 9px 10px; border-bottom: 1px solid var(--ktt-line); text-align: left; vertical-align: top; }
  .t th { background: #f6f7f6; color: var(--ktt-steel); font-weight: 500; white-space: nowrap; }
  .t tr.clickable { cursor: pointer; }
  .t tr.clickable:hover td { background: #f3f6f8; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .small { font-size: 0.85rem; }
  .empty { text-align: center; padding: 28px; }
  .late { color: var(--ktt-danger); font-weight: 500; }
  .scroll { overflow-x: auto; }
  .clip { max-width: 420px; }
  mat-icon.sm { font-size: 18px; width: 18px; height: 18px; vertical-align: -4px; }
`;

// ======================================================================= Daily reports

@Component({
  selector: 'app-daily-tab',
  imports: [RouterLink, MatButtonModule, MatIconModule, ThDatePipe],
  templateUrl: './daily-tab.html',
  styles: TABLE,
})
export class DailyTab implements OnInit {
  private readonly api = inject(ProjectsApi);
  private readonly notify = inject(Notify);
  readonly projectId = input.required<string>();
  readonly canReport = input(false);
  readonly rows = signal<DailyReportRow[]>([]);
  readonly st = DAILY_STATUS;
  readonly w = WEATHER;

  ngOnInit(): void {
    this.api.dailyList(this.projectId(), 0, 60).subscribe({ next: (r) => this.rows.set(r.items), error: (e) => this.notify.error(e) });
  }
}

// ======================================================================= Issues & risks

@Component({
  selector: 'app-issues-tab',
  imports: [FormsModule, MatButtonModule, MatIconModule, MatButtonToggleModule, ThDatePipe],
  templateUrl: './issues-tab.html',
  styles: TABLE,
})
export class IssuesTab implements OnInit {
  private readonly api = inject(ProjectsApi);
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(Notify);
  readonly projectId = input.required<string>();
  readonly canEdit = input(false);
  readonly changed = output<void>();
  readonly rows = signal<Issue[]>([]);
  readonly sev = SEVERITY;
  readonly st = ISSUE_STATUS;
  filterSig = signal('open');
  get filter(): string {
    return this.filterSig();
  }
  set filter(v: string) {
    this.filterSig.set(v);
  }
  readonly shown = computed(() => {
    const f = this.filterSig();
    return this.rows().filter((r) =>
      f === 'all' ? true : f === 'open' ? r.status === 'open' || r.status === 'in_progress' : r.kind === f,
    );
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.records<Issue>(this.projectId(), 'issues').subscribe({ next: (r) => this.rows.set(r), error: (e) => this.notify.error(e) });
  }

  open(item: Issue | null, kind: 'issue' | 'risk' = 'issue'): void {
    this.dialog
      .open(IssueDialog, { data: { projectId: this.projectId(), item, canEdit: this.canEdit(), kindDefault: kind } })
      .afterClosed()
      .subscribe((r) => {
        if (r) {
          this.load();
          this.changed.emit();
        }
      });
  }
}

// ======================================================================= Punch list

@Component({
  selector: 'app-punch-tab',
  imports: [MatButtonModule, MatIconModule, ThDatePipe],
  templateUrl: './punch-tab.html',
  styles: TABLE,
})
export class PunchTab implements OnInit {
  private readonly api = inject(ProjectsApi);
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(Notify);
  readonly projectId = input.required<string>();
  readonly canEdit = input(false);
  readonly changed = output<void>();
  readonly rows = signal<Punch[]>([]);
  readonly openCount = computed(() => this.rows().filter((r) => r.status !== 'verified').length);
  readonly st = PUNCH_STATUS;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.records<Punch>(this.projectId(), 'punch').subscribe({ next: (r) => this.rows.set(r), error: (e) => this.notify.error(e) });
  }

  open(item: Punch | null): void {
    this.dialog
      .open(PunchDialog, { data: { projectId: this.projectId(), item, canEdit: this.canEdit() } })
      .afterClosed()
      .subscribe((r) => {
        if (r) {
          this.load();
          this.changed.emit();
        }
      });
  }
}

// ======================================================================= QC

@Component({
  selector: 'app-qc-tab',
  imports: [MatButtonModule, MatIconModule, ThDatePipe],
  templateUrl: './qc-tab.html',
  styles: TABLE,
})
export class QcTab implements OnInit {
  private readonly api = inject(ProjectsApi);
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(Notify);
  readonly projectId = input.required<string>();
  readonly canEdit = input(false);
  readonly tasks = input<Task[]>([]);
  readonly changed = output<void>();
  readonly rows = signal<Qc[]>([]);
  readonly templates = signal<QcTemplate[]>([]);
  readonly res = QC_RESULT;

  ngOnInit(): void {
    this.load();
    this.api.qcTemplates().subscribe((t) => this.templates.set(t));
  }

  load(): void {
    this.api.records<Qc>(this.projectId(), 'qc').subscribe({ next: (r) => this.rows.set(r), error: (e) => this.notify.error(e) });
  }

  open(item: Qc | null): void {
    this.dialog
      .open(QcDialog, {
        data: { projectId: this.projectId(), item, canEdit: this.canEdit(), templates: this.templates(), tasks: this.tasks().filter((t) => t.leaf) },
        maxWidth: '96vw',
      })
      .afterClosed()
      .subscribe((r) => {
        if (r) {
          this.load();
          this.changed.emit();
        }
      });
  }
}

// ======================================================================= Safety

@Component({
  selector: 'app-safety-tab',
  imports: [MatButtonModule, MatIconModule, ThDatePipe],
  templateUrl: './safety-tab.html',
  styles: TABLE + `.stats { display: flex; gap: 16px; flex-wrap: wrap; }`,
})
export class SafetyTab implements OnInit {
  private readonly api = inject(ProjectsApi);
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(Notify);
  readonly projectId = input.required<string>();
  readonly canEdit = input(false);
  readonly changed = output<void>();
  readonly rows = signal<Safety[]>([]);
  readonly kinds = SAFETY_KIND;
  readonly sev = SEVERITY;

  ngOnInit(): void {
    this.load();
  }

  count(kind: string): number {
    return this.rows().filter((r) => r.kind === kind).length;
  }

  load(): void {
    this.api.records<Safety>(this.projectId(), 'safety').subscribe({ next: (r) => this.rows.set(r), error: (e) => this.notify.error(e) });
  }

  open(item: Safety | null): void {
    this.dialog
      .open(SafetyDialog, { data: { projectId: this.projectId(), item, canEdit: this.canEdit() } })
      .afterClosed()
      .subscribe((r) => {
        if (r) {
          this.load();
          this.changed.emit();
        }
      });
  }
}
