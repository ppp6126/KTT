import { Component, OnDestroy, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Router, RouterLink } from '@angular/router';
import { errorCode } from '../../core/api/api-error';
import { HttpErrorResponse } from '@angular/common/http';
import { ThDatePipe, thDateLong, todayIso } from '../../core/util/format';
import { AttachmentPanel } from '../../shared/attachment-panel';
import { confirmAction } from '../../shared/confirm-dialog';
import { Notify } from '../../shared/notify.service';
import { AuthService } from '../../core/auth/auth.service';
import { DAILY_STATUS, DailyReport, DailyReportSave, ProjectsApi, Task, WEATHER, WORKER_TRADES, WorkerLine } from './projects.api';

interface TaskEntry {
  task: Task;
  pct: number | null;
  note: string;
}

/**
 * รายงานประจำวันหน้างาน ออกแบบให้กรอกบนมือถือได้ด้วยมือเดียว:
 * ปุ่มใหญ่ ตัวนับคนงาน +/- รูปถ่ายจากกล้องโดยตรง
 */
@Component({
  selector: 'app-daily-report-page',
  imports: [FormsModule, RouterLink, MatButtonModule, MatButtonToggleModule, MatFormFieldModule, MatInputModule, MatIconModule, ThDatePipe, AttachmentPanel],
  templateUrl: './daily-report.page.html',
  styleUrl: './daily-report.page.scss',
})
export class DailyReportPage implements OnInit, OnDestroy {
  private readonly api = inject(ProjectsApi);
  private readonly notify = inject(Notify);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);

  /** route: projects/:projectId/daily/new */
  readonly projectId = input<string>();
  /** route: daily-reports/:reportId */
  readonly reportId = input<string>();

  readonly report = signal<DailyReport | null>(null);
  readonly entries = signal<TaskEntry[]>([]);
  readonly ready = signal(false);
  readonly busy = signal(false);
  readonly version = signal(0);
  readonly projectLabel = signal('');
  readonly st = DAILY_STATUS;
  readonly weathers = Object.entries(WEATHER);
  readonly today = todayIso();
  readonly restored = signal(false);
  /** ร่างที่พบในเครื่อง รอผู้ใช้เลือกว่าจะใช้หรือทิ้ง (stale = ข้อมูลในระบบเปลี่ยนหลังจากเก็บร่าง) */
  readonly draft = signal<{ at: number; stale: boolean; m: DailyReportSave; entries: { taskId: string; pct: number | null; note: string }[] } | null>(null);
  private readonly userId = inject(AuthService).user()?.id ?? 'anon';
  private timer?: ReturnType<typeof setInterval>;
  private readonly stashFn = () => this.stash();

  m: DailyReportSave = {
    reportDate: todayIso(),
    weatherAm: 'sunny',
    weatherPm: 'sunny',
    workers: WORKER_TRADES.slice(0, 4).map((trade) => ({ trade, count: 0 })),
    workDone: '',
    workPlanned: '',
    problems: '',
    materialsIn: '',
    equipment: '',
    visitors: '',
    safetyNote: '',
    tasks: [],
  };

  readonly pid = computed(() => this.report()?.projectId ?? this.projectId() ?? '');
  readonly editable = computed(() => (this.report() ? this.report()!.canEdit : true));
  readonly workersTotal = computed(() => {
    this.version();
    return this.m.workers.reduce((s, w) => s + (Number(w.count) || 0), 0);
  });

  ngOnInit(): void {
    if (this.reportId()) {
      this.api.daily(this.reportId()!).subscribe({
        next: (r) => {
          this.apply(r);
          this.loadTasks(r.projectId, r);
        },
        error: (e) => this.notify.error(e),
      });
    } else if (this.projectId()) {
      this.api.get(this.projectId()!).subscribe({
        next: (p) => this.projectLabel.set(`${p.code} ${p.name}`),
        error: (e) => this.notify.error(e),
      });
      this.loadTasks(this.projectId()!, null);
    }
    // เก็บร่างในเครื่องทุก 10 วินาที และตอนปิด/สลับแอป กันข้อมูลหายเมื่อสัญญาณหน้างานหลุด
    this.timer = setInterval(this.stashFn, 10_000);
    window.addEventListener('pagehide', this.stashFn);
    document.addEventListener('visibilitychange', this.stashFn);
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
    this.stash();
    window.removeEventListener('pagehide', this.stashFn);
    document.removeEventListener('visibilitychange', this.stashFn);
  }

  private draftKey(): string {
    // ผูกกับผู้ใช้ ไม่ให้คนถัดไปในเครื่องเดียวกันเห็นร่างของคนอื่น
    return 'ktt.daily-draft.' + this.userId + '.' + (this.report()?.id ?? this.reportId() ?? 'new-' + this.projectId());
  }

  /** สิ่งที่ผู้ใช้กรอก (ใช้เทียบว่ามีอะไรยังไม่บันทึก) */
  private snapshot(): string {
    return JSON.stringify({ m: this.m, entries: this.entries().map((e) => ({ taskId: e.task.id, pct: e.pct, note: e.note })) });
  }

  private baseline = '';

  private stash(): void {
    if (!this.ready() || !this.editable() || this.busy()) return;
    const snap = this.snapshot();
    if (snap === this.baseline) return;
    try {
      // base = ข้อมูลในระบบตอนเริ่มแก้ ใช้ตรวจว่ามีคนแก้รายงานในระบบหลังจากนั้นหรือไม่
      localStorage.setItem(this.draftKey(), JSON.stringify({ at: Date.now(), base: this.baseline, ...JSON.parse(snap) }));
    } catch {
      // เบราว์เซอร์ไม่ให้ใช้พื้นที่เก็บ (โหมดส่วนตัว) ข้ามได้
    }
  }

  private clearDraft(...keys: string[]): void {
    try {
      for (const k of keys) localStorage.removeItem(k);
    } catch {
      // ไม่มีพื้นที่เก็บ ไม่เป็นไร
    }
  }

  private restore(): void {
    if (!this.editable()) return;
    try {
      const raw = localStorage.getItem(this.draftKey());
      if (!raw) return;
      const d = JSON.parse(raw) as { at: number; base?: string; m: DailyReportSave; entries: { taskId: string; pct: number | null; note: string }[] };
      if (!this.report() && d.m.reportDate !== this.m.reportDate) return;
      if (JSON.stringify({ m: d.m, entries: d.entries }) === this.baseline) {
        this.clearDraft(this.draftKey());
        return;
      }
      this.draft.set({ at: d.at, stale: !!this.report() && d.base !== undefined && d.base !== this.baseline, m: d.m, entries: d.entries });
    } catch {
      // ร่างเสียหาย ข้าม
    }
  }

  dateOf(ms: number): Date {
    return new Date(ms);
  }

  applyDraft(): void {
    const d = this.draft();
    if (!d) return;
    this.m = { ...this.m, ...d.m };
    const map = new Map(d.entries.map((e) => [e.taskId, e]));
    this.entries.set(this.entries().map((e) => (map.has(e.task.id) ? { ...e, pct: map.get(e.task.id)!.pct, note: map.get(e.task.id)!.note } : e)));
    this.draft.set(null);
    this.restored.set(true);
    this.tick();
  }

  discardDraft(): void {
    this.clearDraft(this.draftKey());
    this.draft.set(null);
  }

  private loadTasks(projectId: string, r: DailyReport | null): void {
    this.api.schedule(projectId).subscribe({
      next: (s) => {
        const set = new Map((r?.tasks ?? []).map((t) => [t.taskId, t]));
        // งานย่อยที่ยังไม่เสร็จ หรือที่รายงานฉบับนี้กรอกไว้ ; งานที่อยู่ในช่วงแผนขึ้นก่อน
        const leaves = s.tasks.filter((t) => t.leaf && (t.progressPct < 100 || set.has(t.id)));
        const active = (t: Task) => (t.plannedStart && t.plannedStart <= this.m.reportDate && (!t.plannedEnd || t.plannedEnd >= this.m.reportDate) ? 0 : 1);
        leaves.sort((a, b) => active(a) - active(b) || a.sortOrder - b.sortOrder);
        this.entries.set(leaves.map((t) => ({ task: t, pct: set.get(t.id)?.progressPct ?? null, note: set.get(t.id)?.note ?? '' })));
        this.baseline = this.snapshot();
        this.restore();
        this.ready.set(true);
      },
      error: (e) => {
        this.notify.error(e);
        this.ready.set(true);
      },
    });
  }

  private apply(r: DailyReport): void {
    this.report.set(r);
    this.projectLabel.set(`${r.projectCode} ${r.projectName}`);
    const trades = new Map(r.workers.map((w) => [w.trade, w.count]));
    const base = WORKER_TRADES.slice(0, 4).filter((t) => !trades.has(t)).map((trade) => ({ trade, count: 0 }));
    this.m = {
      reportDate: r.reportDate,
      weatherAm: r.weatherAm,
      weatherPm: r.weatherPm,
      workers: [...r.workers.map((w) => ({ ...w })), ...(r.canEdit ? base : [])],
      workDone: r.workDone ?? '',
      workPlanned: r.workPlanned ?? '',
      problems: r.problems ?? '',
      materialsIn: r.materialsIn ?? '',
      equipment: r.equipment ?? '',
      visitors: r.visitors ?? '',
      safetyNote: r.safetyNote ?? '',
      tasks: [],
    };
    this.tick();
  }

  longDate(d: string): string {
    return thDateLong(d);
  }

  tick(): void {
    this.version.update((v) => v + 1);
  }

  bump(w: WorkerLine, d: number): void {
    w.count = Math.max(0, (Number(w.count) || 0) + d);
    this.tick();
  }

  private body(): DailyReportSave {
    return {
      ...this.m,
      weatherAm: this.m.weatherAm || null,
      weatherPm: this.m.weatherPm || null,
      workers: this.m.workers.filter((w) => w.trade.trim() && Number(w.count) > 0).map((w) => ({ trade: w.trade.trim(), count: Number(w.count) })),
      workDone: this.m.workDone || null,
      workPlanned: this.m.workPlanned || null,
      problems: this.m.problems || null,
      materialsIn: this.m.materialsIn || null,
      equipment: this.m.equipment || null,
      visitors: this.m.visitors || null,
      safetyNote: this.m.safetyNote || null,
      tasks: this.entries()
        .filter((e) => e.pct !== null && !Number.isNaN(e.pct))
        .map((e) => ({ taskId: e.task.id, progressPct: Math.min(100, Math.max(0, Number(e.pct))), note: e.note || null })),
    };
  }

  save(submit: boolean): void {
    const r = this.report();
    if (submit && !this.m.workDone?.trim()) {
      this.notify.error(null, 'กรุณากรอกงานที่ทำวันนี้ก่อนส่งรายงาน');
      return;
    }
    this.busy.set(true);
    const key = this.draftKey();
    const req = r ? this.api.updateDaily(r.id, this.body()) : this.api.createDaily(this.projectId()!, this.body());
    req.subscribe({
      next: (saved) => {
        this.clearDraft(key, 'ktt.daily-draft.' + saved.id);
        this.restored.set(false);
        this.baseline = this.snapshot();
        if (submit) {
          this.api.submitDaily(saved.id).subscribe({
            next: (s) => {
              this.busy.set(false);
              this.notify.ok('ส่งรายงานแล้ว');
              this.router.navigate(['/projects', s.projectId, 'daily']);
            },
            error: (e) => {
              this.busy.set(false);
              this.apply(saved);
              this.notify.error(e);
            },
          });
          return;
        }
        this.busy.set(false);
        this.notify.ok('บันทึกแล้ว');
        if (!r) {
          this.router.navigate(['/daily-reports', saved.id], { replaceUrl: true });
        }
        this.apply(saved);
        this.baseline = this.snapshot();
      },
      error: (e) => {
        this.busy.set(false);
        if (errorCode(e) === 'report_exists' && e instanceof HttpErrorResponse && e.error?.details?.id) {
          this.notify.error(e, 'มีรายงานของวันนี้แล้ว กำลังเปิดฉบับเดิม');
          this.router.navigate(['/daily-reports', e.error.details.id]);
          return;
        }
        if (e instanceof HttpErrorResponse && e.status === 0) {
          this.stash();
          this.notify.error(null, 'ไม่มีสัญญาณ ข้อมูลเก็บไว้ในเครื่องนี้แล้ว กดบันทึกอีกครั้งเมื่อมีสัญญาณ');
          return;
        }
        this.notify.error(e);
      },
    });
  }

  ack(): void {
    this.api.acknowledgeDaily(this.report()!.id).subscribe({ next: (r) => this.apply(r), error: (e) => this.notify.error(e) });
  }

  remove(): void {
    confirmAction(this.dialog, { title: 'ลบรายงาน', message: 'ลบรายงานฉบับร่างนี้', confirmText: 'ลบ', danger: true }).subscribe((ok) => {
      if (!ok) return;
      const pid = this.pid();
      this.api.deleteDaily(this.report()!.id).subscribe({
        next: () => this.router.navigate(['/projects', pid, 'daily']),
        error: (e) => this.notify.error(e),
      });
    });
  }
}
