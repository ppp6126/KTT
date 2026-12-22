import { Component, OnInit, computed, effect, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTabsModule } from '@angular/material/tabs';
import { Location } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { Perm } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ThDatePipe } from '../../core/util/format';
import { MoneyPipe } from '../../core/util/money';
import { AttachmentPanel } from '../../shared/attachment-panel';
import { confirmAction } from '../../shared/confirm-dialog';
import { Notify } from '../../shared/notify.service';
import { ContractPage } from '../contracts/contract.page';
import { ContractsApi } from '../contracts/contracts.api';
import { ProgressBar } from './progress-bar';
import { ProjectDialog } from './project-dialog';
import { PROJECT_STATUS, Project, ProjectsApi, Schedule } from './projects.api';
import { SCurve } from './s-curve';
import { ScheduleEditor } from './schedule-editor';
import { DailyTab, IssuesTab, PunchTab, QcTab, SafetyTab } from './site-tabs';
import { ProjectCostView } from '../reports/project-cost';

const TABS = ['overview', 'schedule', 'daily', 'issues', 'punch', 'qc', 'safety', 'docs', 'contract', 'cost'] as const;

@Component({
  selector: 'app-project-detail-page',
  imports: [
    RouterLink,
    MatTabsModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    ThDatePipe,
    MoneyPipe,
    ProgressBar,
    SCurve,
    ScheduleEditor,
    DailyTab,
    IssuesTab,
    PunchTab,
    QcTab,
    SafetyTab,
    ProjectCostView,
    AttachmentPanel,
    ContractPage,
  ],
  templateUrl: './project-detail.page.html',
  styleUrl: './project-detail.page.scss',
})
export class ProjectDetailPage implements OnInit {
  private readonly api = inject(ProjectsApi);
  private readonly contracts = inject(ContractsApi);
  private readonly notify = inject(Notify);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  readonly auth = inject(AuthService);
  readonly Perm = Perm;
  readonly canContract = this.auth.can(Perm.CONTRACT_READ) || this.auth.can(Perm.FINANCE_READ);
  readonly canCost = this.auth.can(Perm.COST_VIEW);
  /** แท็บที่ผู้ใช้เห็นจริง (แท็บสัญญาและต้นทุนขึ้นกับสิทธิ์) ใช้แปลงชื่อแท็บ <-> ลำดับ */
  private readonly tabs = TABS.filter((t) => (t !== 'contract' || this.canContract) && (t !== 'cost' || this.canCost));

  readonly id = input.required<string>();
  readonly tab = input<string>();

  readonly p = signal<Project | null>(null);
  readonly schedule = signal<Schedule | null>(null);
  readonly status_ = PROJECT_STATUS;
  readonly selected = signal(0);
  readonly tabIndex = computed(() => this.selected());

  constructor() {
    effect(() => {
      const t = this.tab();
      const i = this.tabs.indexOf((t ?? 'overview') as (typeof TABS)[number]);
      this.selected.set(i < 0 ? 0 : i);
    });
  }

  ngOnInit(): void {
    this.reload();
    this.api.schedule(this.id()).subscribe({ next: (s) => this.schedule.set(s), error: (e) => this.notify.error(e) });
  }

  reload(): void {
    this.api.get(this.id()).subscribe({ next: (p) => this.p.set(p), error: (e) => this.notify.error(e) });
  }

  goTab(i: number): void {
    this.selected.set(i);
    const key = this.tabs[i] ?? 'overview';
    this.location.replaceState(key === 'overview' ? `/projects/${this.id()}` : `/projects/${this.id()}/${key}`);
  }

  goTabKey(key: (typeof TABS)[number]): void {
    this.goTab(this.tabs.indexOf(key));
  }

  onScheduleSaved(s: Schedule): void {
    this.schedule.set(s);
    this.reload();
  }

  edit(): void {
    this.dialog
      .open(ProjectDialog, { data: this.p() })
      .afterClosed()
      .subscribe((p) => p && this.p.set(p));
  }

  remove(): void {
    const p = this.p()!;
    confirmAction(this.dialog, { title: 'ลบโครงการ', message: `ลบ ${p.code} ${p.name}`, confirmText: 'ลบโครงการ', danger: true }).subscribe((ok) => {
      if (!ok) return;
      this.api.delete(p.id).subscribe({
        next: () => {
          this.notify.ok('ลบโครงการแล้ว');
          this.router.navigate(['/projects']);
        },
        error: (e) => this.notify.error(e),
      });
    });
  }

  createContract(): void {
    const p = this.p()!;
    this.contracts.create({ projectId: p.id, title: p.name, amount: 0, vatEnabled: true }).subscribe({
      next: () => {
        this.notify.ok('สร้างสัญญาฉบับร่างแล้ว แก้ไขมูลค่าและงวดงานได้เลย');
        this.reload();
      },
      error: (e) => this.notify.error(e),
    });
  }
}
