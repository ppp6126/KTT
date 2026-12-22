import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';
import { Subject, debounceTime } from 'rxjs';
import { errorMessage } from '../../core/api/api-error';
import { Perm } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ThDatePipe, todayIso } from '../../core/util/format';
import { MoneyPipe, round2 } from '../../core/util/money';
import { Notify } from '../../shared/notify.service';
import { PurchaseApi } from '../purchase/purchase.api';
import { ApApi, BILL_STATUS, BillRow, COST_CATEGORY, PV_STATUS, Pv, PvRow } from './ap.api';

export const PAY_METHOD: Record<string, string> = { transfer: 'โอนเงิน', cheque: 'เช็ค', cash: 'เงินสด' };

// ======================================================================= สร้างใบสำคัญจ่าย

@Component({
  selector: 'app-pv-dialog',
  imports: [FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MatCheckboxModule, MoneyPipe, ThDatePipe],
  templateUrl: './pv-dialog.html',
  styleUrl: './pv-dialog.scss',
})
export class PvDialog implements OnInit {
  private readonly api = inject(ApApi);
  private readonly ref = inject(MatDialogRef<PvDialog, Pv>);
  readonly data = inject<{ supplierId?: string; billId?: string } | null>(MAT_DIALOG_DATA);
  readonly suppliers = toSignal(inject(PurchaseApi).supplierOptions(), { initialValue: [] });
  readonly methods = Object.entries(PAY_METHOD);
  readonly bills = signal<BillRow[]>([]);
  readonly version = signal(0);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  supplierId = this.data?.supplierId ?? '';
  payDate = todayIso();
  method = 'transfer';
  notes = '';
  sel: Record<string, boolean> = {};
  amt: Record<string, number> = {};

  readonly total = computed(() => {
    this.version();
    return round2(this.bills().reduce((s, b) => s + (this.sel[b.id] ? Number(this.amt[b.id]) || 0 : 0), 0));
  });

  ngOnInit(): void {
    if (this.supplierId) this.loadBills();
  }

  round(n: number): number {
    return round2(n);
  }

  touch(): void {
    this.version.update((v) => v + 1);
  }

  loadBills(): void {
    this.sel = {};
    this.amt = {};
    this.api.bills({ supplierId: this.supplierId, open: true, page: 0, size: 200 }).subscribe((r) => {
      const open = r.items.filter((b) => b.status === 'approved' || b.status === 'partial');
      for (const b of open) {
        const pick = !this.data?.billId || this.data.billId === b.id;
        this.sel[b.id] = pick;
        this.amt[b.id] = pick ? round2(b.outstanding ?? 0) : 0;
      }
      this.bills.set(open);
      this.touch();
    });
  }

  save(): void {
    const lines = this.bills()
      .filter((b) => this.sel[b.id] && Number(this.amt[b.id]) > 0)
      .map((b) => ({ billId: b.id, amount: Number(this.amt[b.id]) }));
    this.busy.set(true);
    this.api.createVoucher({ supplierId: this.supplierId, payDate: this.payDate, method: this.method, bankRef: null, notes: this.notes || null, lines }).subscribe({
      next: (r) => this.ref.close(r),
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }
}

// ======================================================================= หน้ารวมเจ้าหนี้

@Component({
  selector: 'app-ap-page',
  imports: [FormsModule, RouterLink, MatButtonModule, MatButtonToggleModule, MatIconModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatCheckboxModule, MatPaginatorModule, ThDatePipe, MoneyPipe],
  templateUrl: './ap-page.html',
  styleUrl: '../../shared/doc.scss',
})
export class ApPage implements OnInit {
  private readonly api = inject(ApApi);
  private readonly notify = inject(Notify);
  private readonly dialog = inject(MatDialog);
  readonly router = inject(Router);
  readonly canWrite = inject(AuthService).can(Perm.AP_WRITE);
  readonly bst = BILL_STATUS;
  readonly pst = PV_STATUS;
  readonly cat = COST_CATEGORY;
  readonly methodLabel = PAY_METHOD;
  readonly billStatuses = Object.entries(BILL_STATUS);
  readonly pvStatuses = Object.entries(PV_STATUS);
  readonly bills = signal<BillRow[]>([]);
  readonly pvs = signal<PvRow[]>([]);
  readonly total = signal(0);
  readonly outstanding = signal(0);
  readonly overdue = signal(0);
  readonly search$ = new Subject<void>();
  view: 'bill' | 'pv' = 'bill';
  q = '';
  status = '';
  openOnly = false;
  page = 0;
  size = 20;

  constructor() {
    this.search$.pipe(debounceTime(300), takeUntilDestroyed()).subscribe(() => {
      this.page = 0;
      this.load();
    });
  }

  ngOnInit(): void {
    if (history.state?.view === 'pv') this.view = 'pv';
    this.load();
    this.loadKpis();
  }

  loadKpis(): void {
    this.api.bills({ open: true, page: 0, size: 200 }).subscribe((r) => {
      const open = r.items.filter((b) => b.outstanding);
      this.outstanding.set(round2(open.reduce((s, b) => s + (b.outstanding ?? 0), 0)));
      this.overdue.set(round2(open.filter((b) => b.overdue).reduce((s, b) => s + (b.outstanding ?? 0), 0)));
    });
  }

  load(): void {
    if (this.view === 'bill') {
      this.api.bills({ q: this.q.trim(), status: this.status, open: this.openOnly, page: this.page, size: this.size }).subscribe({
        next: (r) => (this.bills.set(r.items), this.total.set(r.total)),
        error: (e) => this.notify.error(e),
      });
    } else {
      this.api.vouchers({ status: this.status, page: this.page, size: this.size }).subscribe({
        next: (r) => (this.pvs.set(r.items), this.total.set(r.total)),
        error: (e) => this.notify.error(e),
      });
    }
  }

  onPage(e: PageEvent): void {
    this.page = e.pageIndex;
    this.size = e.pageSize;
    this.load();
  }

  pay(): void {
    this.dialog
      .open(PvDialog, { maxWidth: '96vw' })
      .afterClosed()
      .subscribe((r) => r && this.router.navigate(['/ap/vouchers', r.id]));
  }
}
