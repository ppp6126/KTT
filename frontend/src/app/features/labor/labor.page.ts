import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTabsModule } from '@angular/material/tabs';
import { errorMessage } from '../../core/api/api-error';
import { Perm } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ThDatePipe, addDaysIso, thDateShort, todayIso } from '../../core/util/format';
import { MoneyPipe, QtyPipe, round2 } from '../../core/util/money';
import { confirmAction } from '../../shared/confirm-dialog';
import { Notify } from '../../shared/notify.service';
import { Options } from '../../shared/options';
import { prompt } from '../../shared/prompt-dialog';
import { PurchaseApi } from '../purchase/purchase.api';
import { Entry, SubcontractApi, WageLine, WagePayment, Worker } from '../subcontract/subcontract.api';

const DOW = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];

/** วันจันทร์ของสัปดาห์ที่มีวันนี้ */
function monday(iso: string): string {
  const d = new Date(iso + 'T00:00:00');
  const back = (d.getDay() + 6) % 7;
  return addDaysIso(iso, -back);
}

// ======================================================================= แรงงาน

@Component({
  selector: 'app-worker-dialog',
  imports: [FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MatCheckboxModule],
  templateUrl: './worker-dialog.html',
  styleUrl: './worker-dialog.scss',
})
export class WorkerDialog {
  private readonly api = inject(SubcontractApi);
  private readonly ref = inject(MatDialogRef<WorkerDialog, Worker>);
  readonly subs = toSignal(inject(PurchaseApi).supplierOptions('subcontractor'), { initialValue: [] });
  readonly w = inject<Worker | null>(MAT_DIALOG_DATA);
  readonly error = signal<string | null>(null);
  m = {
    name: this.w?.name ?? '',
    nickname: this.w?.nickname ?? null,
    trade: this.w?.trade ?? null,
    dailyWage: this.w?.dailyWage ?? 400,
    otRate: this.w?.otRate ?? 75,
    phone: this.w?.phone ?? null,
    idCard: this.w?.idCard ?? null,
    supplierId: this.w?.supplierId ?? null,
    active: this.w?.active ?? true,
  };

  save(): void {
    this.api.saveWorker(this.w?.id ?? null, { ...this.m, dailyWage: Number(this.m.dailyWage) || 0, otRate: Number(this.m.otRate) || 0 }).subscribe({
      next: (r) => this.ref.close(r),
      error: (e) => this.error.set(errorMessage(e)),
    });
  }
}

// ======================================================================= สรุปจ่ายค่าแรง

@Component({
  selector: 'app-wage-dialog',
  imports: [FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MoneyPipe, QtyPipe],
  templateUrl: './wage-dialog.html',
  styleUrl: './wage-dialog.scss',
})
export class WageDialog implements OnInit {
  private readonly api = inject(SubcontractApi);
  private readonly ref = inject(MatDialogRef<WageDialog, WagePayment>);
  readonly projects = toSignal(inject(Options).projects(), { initialValue: [] });
  readonly lines = signal<WageLine[]>([]);
  readonly total = computed(() => round2(this.lines().reduce((s, l) => s + l.amount, 0)));
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  from = addDaysIso(todayIso(), -13);
  to = todayIso();
  projectId: string | null = null;
  notes = '';

  ngOnInit(): void {
    this.preview();
  }

  preview(): void {
    if (!this.from || !this.to) return;
    this.api.wagePreview(this.from, this.to, this.projectId ?? undefined).subscribe({ next: (l) => this.lines.set(l), error: (e) => this.error.set(errorMessage(e)) });
  }

  save(): void {
    this.busy.set(true);
    this.api.createWagePayment({ from: this.from, to: this.to, projectId: this.projectId, notes: this.notes || null }).subscribe({
      next: (r) => this.ref.close(r),
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }
}

// ======================================================================= หน้าแรงงาน

interface Cell {
  days: number | null;
  ot: number | null;
  locked: boolean;
  dirty: boolean;
}

@Component({
  selector: 'app-labor-page',
  imports: [FormsModule, MatTabsModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatCheckboxModule, MoneyPipe, QtyPipe, ThDatePipe],
  templateUrl: './labor.page.html',
  styleUrls: ['../../shared/doc.scss', './labor.page.scss'],
})
export class LaborPage implements OnInit {
  private readonly api = inject(SubcontractApi);
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(Notify);
  readonly canWrite = inject(AuthService).can(Perm.LABOR_WRITE);
  readonly projects = toSignal(inject(Options).projects(), { initialValue: [] });
  readonly today = todayIso();
  readonly workers = signal<Worker[]>([]);
  readonly sheetWorkers = signal<Worker[]>([]);
  readonly payments = signal<WagePayment[]>([]);
  readonly expanded = signal<string | null>(null);
  readonly busy = signal(false);
  readonly dirty = signal(false);
  readonly version = signal(0);
  showInactive = false;
  projectId = '';
  from = monday(todayIso());
  days: string[] = [];
  private cells = new Map<string, Cell>();

  readonly shownWorkers = computed(() => this.workers().filter((w) => this.showInactive || w.active));
  readonly sheetDays = computed(() => {
    this.version();
    let s = 0;
    for (const c of this.cells.values()) s += c.days ?? 0;
    return s;
  });
  readonly sheetWage = computed(() => {
    this.version();
    return round2(this.sheetWorkers().reduce((s, w) => s + this.rowWage(w), 0));
  });

  ngOnInit(): void {
    this.setDays();
    this.loadWorkers();
    this.loadPayments();
  }

  private setDays(): void {
    this.days = Array.from({ length: 7 }, (_, i) => addDaysIso(this.from, i));
  }

  dow(d: string): string {
    return DOW[new Date(d + 'T00:00:00').getDay()];
  }

  short(d: string): string {
    return thDateShort(d);
  }

  isWeekend(d: string): boolean {
    const g = new Date(d + 'T00:00:00').getDay();
    return g === 0 || g === 6;
  }

  loadWorkers(): void {
    this.api.workers(false).subscribe((w) => this.workers.set(w));
  }

  loadPayments(): void {
    this.api.wagePayments().subscribe((p) => this.payments.set(p));
  }

  shift(n: number): void {
    if (this.dirty() && !window.confirm('มีข้อมูลที่ยังไม่บันทึก ต้องการเปลี่ยนสัปดาห์หรือไม่?')) return;
    this.from = addDaysIso(this.from, n);
    this.setDays();
    this.loadSheet();
  }

  loadSheet(): void {
    if (!this.projectId) return;
    this.api.timesheet(this.projectId, this.days[0], this.days[6]).subscribe({
      next: (t) => {
        this.cells.clear();
        for (const e of t.entries) this.cells.set(e.workerId + e.workDate, { days: e.days, ot: e.otHours || null, locked: !!e.locked, dirty: false });
        this.sheetWorkers.set(t.workers);
        this.dirty.set(false);
        this.version.update((v) => v + 1);
      },
      error: (e) => this.notify.error(e),
    });
  }

  cell(workerId: string, d: string): Cell {
    const k = workerId + d;
    let c = this.cells.get(k);
    if (!c) {
      c = { days: null, ot: null, locked: false, dirty: false };
      this.cells.set(k, c);
    }
    return c;
  }

  mark(c: Cell): void {
    c.dirty = true;
    this.dirty.set(true);
    this.version.update((v) => v + 1);
  }

  rowDays(workerId: string): number {
    this.version();
    return this.days.reduce((s, d) => s + (this.cells.get(workerId + d)?.days ?? 0), 0);
  }

  rowWage(w: Worker): number {
    let s = 0;
    for (const d of this.days) {
      const c = this.cells.get(w.id + d);
      if (c?.days) s += c.days * w.dailyWage + (Number(c.ot) || 0) * w.otRate;
    }
    return round2(s);
  }

  saveSheet(): void {
    const entries: Entry[] = [];
    for (const w of this.sheetWorkers()) {
      for (const d of this.days) {
        const c = this.cells.get(w.id + d);
        if (c?.dirty) entries.push({ workerId: w.id, workDate: d, days: c.days ?? 0, otHours: Number(c.ot) || 0, note: null });
      }
    }
    if (entries.some((e) => e.otHours > 0 && !e.days)) {
      this.notify.error('บันทึก OT ต้องมีวันทำงานด้วย');
      return;
    }
    this.busy.set(true);
    this.api.saveTimesheet(this.projectId, entries).subscribe({
      next: () => {
        this.busy.set(false);
        this.notify.ok('บันทึกเวลาทำงานแล้ว');
        this.loadSheet();
      },
      error: (e) => {
        this.busy.set(false);
        this.notify.error(e);
      },
    });
  }

  editWorker(w: Worker | null): void {
    this.dialog
      .open(WorkerDialog, { data: w })
      .afterClosed()
      .subscribe((r) => {
        if (!r) return;
        this.loadWorkers();
        this.loadSheet();
      });
  }

  newWage(): void {
    this.dialog
      .open(WageDialog, { maxWidth: '96vw' })
      .afterClosed()
      .subscribe((r) => {
        if (!r) return;
        this.notify.ok(`สร้าง ${r.docNo} แล้ว`);
        this.loadPayments();
        this.loadSheet();
      });
  }

  pay(p: WagePayment): void {
    prompt(this.dialog, { title: `จ่ายค่าแรง ${p.docNo}`, message: 'ระบุวันที่จ่ายจริง (ปปปป-ดด-วว)', label: 'วันที่จ่าย', value: todayIso(), confirmText: 'บันทึกจ่าย', required: true }).subscribe((v) => {
      if (!v) return;
      this.api.wageAction(p.id, 'pay', v).subscribe({ next: () => this.loadPayments(), error: (e) => this.notify.error(e) });
    });
  }

  voidWage(p: WagePayment): void {
    confirmAction(this.dialog, { title: 'ยกเลิกใบสรุปค่าแรง', message: `ยกเลิก ${p.docNo}? วันทำงานจะกลับมาแก้ไขได้`, confirmText: 'ยกเลิกเอกสาร', danger: true }).subscribe((ok) => {
      if (!ok) return;
      this.api.wageAction(p.id, 'void').subscribe({
        next: () => {
          this.loadPayments();
          this.loadSheet();
        },
        error: (e) => this.notify.error(e),
      });
    });
  }
}
