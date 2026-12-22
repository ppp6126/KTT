import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { errorMessage } from '../../core/api/api-error';
import { ThDatePipe, addDaysIso, todayIso } from '../../core/util/format';
import { MoneyPipe, round2 } from '../../core/util/money';
import { CustomerPicker } from '../../shared/lookups';
import { DOC_TYPE, FinanceApi, PAY_METHOD, SalesDoc, SalesDocRow } from './finance.api';

const STYLES = `
  .content { width: min(560px, 88vw); }
  .full { display: block; width: 100%; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; column-gap: 12px; row-gap: 10px; }
  @media (max-width: 520px) { .grid { grid-template-columns: 1fr; } }
  .err { color: var(--ktt-danger); margin: 0 0 12px; }
  .sum { margin: 4px 0 12px; padding: 10px 12px; background: #f6f7f6; border-radius: 6px; }
  .sum div { display: flex; justify-content: space-between; gap: 12px; padding: 2px 0; font-variant-numeric: tabular-nums; }
  .sum .strong { font-weight: 600; border-top: 1px solid var(--ktt-line); margin-top: 4px; padding-top: 6px; }
  .bad { color: var(--ktt-danger); }
  .muted.small { font-size: 0.85rem; }
`;

// ======================================================================= รับชำระ

@Component({
  selector: 'app-payment-dialog',
  imports: [FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MoneyPipe],
  templateUrl: './payment-dialog.html',
  styles: STYLES,
})
export class PaymentDialog {
  private readonly api = inject(FinanceApi);
  private readonly ref = inject(MatDialogRef<PaymentDialog, SalesDoc>);
  readonly d = inject<SalesDoc>(MAT_DIALOG_DATA);
  readonly methods = Object.entries(PAY_METHOD);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly v = signal(0);
  readonly Math = Math;

  /** ค่าตั้งต้น: รับชำระเต็มยอดค้าง (ถ้ายังไม่เคยรับ ใช้ยอดหัก ณ ที่จ่าย/เงินประกันตามใบแจ้งหนี้) */
  readonly m = (() => {
    const first = this.d.settledAmount === 0;
    const wht = first ? this.d.whtAmount : 0;
    const ret = first ? this.d.retentionAmount : 0;
    return {
      paidDate: todayIso(),
      method: 'transfer',
      reference: '',
      cashAmount: round2((this.d.outstanding ?? 0) - wht - ret),
      whtAmount: wht,
      retentionAmount: ret,
      notes: '',
    };
  })();

  readonly settled = computed(() => {
    this.v();
    return round2((Number(this.m.cashAmount) || 0) + (Number(this.m.whtAmount) || 0) + (Number(this.m.retentionAmount) || 0));
  });

  save(): void {
    this.busy.set(true);
    this.error.set(null);
    this.api
      .pay(this.d.id, {
        paidDate: this.m.paidDate,
        method: this.m.method,
        reference: this.m.reference || null,
        cashAmount: Number(this.m.cashAmount) || 0,
        whtAmount: Number(this.m.whtAmount) || 0,
        retentionAmount: Number(this.m.retentionAmount) || 0,
        notes: this.m.notes || null,
      })
      .subscribe({
        next: (r) => this.ref.close(r),
        error: (e) => {
          this.busy.set(false);
          this.error.set(errorMessage(e));
        },
      });
  }
}

// ======================================================================= ใบวางบิล

@Component({
  selector: 'app-billing-note-dialog',
  imports: [FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatButtonModule, MatCheckboxModule, MatIconModule, MoneyPipe, ThDatePipe, CustomerPicker],
  templateUrl: './billing-note-dialog.html',
  styles:
    STYLES +
    `
    .wide { width: min(680px, 92vw); }
    .inv { width: 100%; border-collapse: collapse; }
    .inv th, .inv td { padding: 6px 8px; border-bottom: 1px solid var(--ktt-line); text-align: left; font-size: 0.9rem; }
    .inv th { color: var(--ktt-steel); font-weight: 500; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
  `,
})
export class BillingNoteDialog {
  private readonly api = inject(FinanceApi);
  private readonly ref = inject(MatDialogRef<BillingNoteDialog, SalesDoc>);
  readonly data = inject<{ customerId: string; invoiceIds: string[] } | null>(MAT_DIALOG_DATA);
  readonly dt = DOC_TYPE;
  readonly customerId = signal<string | null>(this.data?.customerId ?? null);
  readonly invoices = signal<SalesDocRow[]>([]);
  readonly sel = signal(new Set<string>(this.data?.invoiceIds ?? []));
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly selectedTotal = computed(() =>
    round2(this.invoices().filter((r) => this.sel().has(r.id)).reduce((s, r) => s + (r.outstanding ?? 0), 0)),
  );
  docDate = todayIso();
  dueDate = addDaysIso(todayIso(), 30);
  notes = '';

  constructor() {
    if (this.customerId()) this.loadInvoices();
  }

  pick(id: string | null): void {
    this.customerId.set(id);
    this.sel.set(new Set());
    if (id) this.loadInvoices();
  }

  private loadInvoices(): void {
    this.api.list({ type: 'invoices', customerId: this.customerId()!, open: true, page: 0, size: 100 }).subscribe((r) => this.invoices.set(r.items));
  }

  toggle(id: string): void {
    this.sel.update((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  save(): void {
    this.busy.set(true);
    this.error.set(null);
    this.api
      .billingNote({ customerId: this.customerId()!, docDate: this.docDate, dueDate: this.dueDate || null, notes: this.notes || null, invoiceIds: [...this.sel()] })
      .subscribe({
        next: (d) => this.ref.close(d),
        error: (e) => {
          this.busy.set(false);
          this.error.set(errorMessage(e));
        },
      });
  }
}

// ======================================================================= ใบลดหนี้

@Component({
  selector: 'app-credit-note-dialog',
  imports: [FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatButtonModule, MoneyPipe],
  templateUrl: './credit-note-dialog.html',
  styles: STYLES,
})
export class CreditNoteDialog {
  private readonly api = inject(FinanceApi);
  private readonly ref = inject(MatDialogRef<CreditNoteDialog, SalesDoc>);
  readonly d = inject<SalesDoc>(MAT_DIALOG_DATA);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly v = signal(0);
  readonly m = { docDate: todayIso(), correctAmount: this.d.taxableAmount as number | string, reason: '' };
  readonly diff = computed(() => {
    this.v();
    return round2(this.d.taxableAmount - (Number(this.m.correctAmount) || 0));
  });
  readonly vat = computed(() => (this.d.vatEnabled ? round2((this.diff() * this.d.vatPct) / 100) : 0));

  save(): void {
    this.busy.set(true);
    this.error.set(null);
    this.api
      .creditNote({ refDocId: this.d.id, docDate: this.m.docDate, correctAmount: Number(this.m.correctAmount) || 0, reason: this.m.reason.trim(), notes: null })
      .subscribe({
        next: (r) => this.ref.close(r),
        error: (e) => {
          this.busy.set(false);
          this.error.set(errorMessage(e));
        },
      });
  }
}
