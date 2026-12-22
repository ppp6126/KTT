import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';
import { errorMessage } from '../../core/api/api-error';
import { ThDatePipe, todayIso } from '../../core/util/format';
import { MoneyPipe, QtyPipe, round2 } from '../../core/util/money';
import { confirmAction } from '../../shared/confirm-dialog';
import { MaterialInput } from '../../shared/material-input';
import { Notify } from '../../shared/notify.service';
import { Options } from '../../shared/options';
import { prompt } from '../../shared/prompt-dialog';
import { PR_STATUS, Pr, PrItem, PrSave, PurchaseApi, Quote, QuoteSave } from './purchase.api';

// ======================================================================= บันทึกราคาจากผู้ขาย

@Component({
  selector: 'app-quote-dialog',
  imports: [FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MatCheckboxModule, MoneyPipe, QtyPipe],
  templateUrl: './quote-dialog.html',
  styleUrl: './quote-dialog.scss',
})
export class QuoteDialog {
  private readonly api = inject(PurchaseApi);
  private readonly ref = inject(MatDialogRef<QuoteDialog, Pr>);
  readonly data = inject<{ prId: string; items: PrItem[]; quote: Quote | null }>(MAT_DIALOG_DATA);
  readonly suppliers = toSignal(this.api.supplierOptions('supplier'), { initialValue: [] });
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly v = signal(0);
  m: QuoteSave = {
    supplierId: this.data.quote?.supplierId ?? '',
    quoteRef: this.data.quote?.quoteRef ?? '',
    quoteDate: this.data.quote?.quoteDate ?? todayIso(),
    deliveryDays: this.data.quote?.deliveryDays ?? null,
    creditDays: this.data.quote?.creditDays ?? null,
    vatIncluded: this.data.quote?.vatIncluded ?? false,
    prices: { ...(this.data.quote?.prices ?? {}) },
    notes: this.data.quote?.notes ?? '',
  };
  readonly total = computed(() => {
    this.v();
    return round2(this.data.items.reduce((s, it) => s + this.line(it), 0));
  });

  line(it: PrItem): number {
    const p = this.m.prices[it.id!];
    return p === null || p === undefined || (p as unknown) === '' ? 0 : round2(Number(p) * it.quantity);
  }

  save(): void {
    const prices: Record<string, number | null> = {};
    for (const it of this.data.items) {
      const p = this.m.prices[it.id!];
      prices[it.id!] = p === null || p === undefined || (p as unknown) === '' ? null : Number(p);
    }
    this.busy.set(true);
    this.api
      .saveQuote(this.data.prId, this.data.quote?.id ?? null, {
        ...this.m,
        prices,
        quoteRef: this.m.quoteRef || null,
        quoteDate: this.m.quoteDate || null,
        deliveryDays: this.m.deliveryDays === null || (this.m.deliveryDays as unknown) === '' ? null : Number(this.m.deliveryDays),
        creditDays: this.m.creditDays === null || (this.m.creditDays as unknown) === '' ? null : Number(this.m.creditDays),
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

// ======================================================================= หน้าใบขอซื้อ

@Component({
  selector: 'app-pr-page',
  imports: [FormsModule, RouterLink, MatButtonModule, MatIconModule, MatMenuModule, MatFormFieldModule, MatInputModule, MatSelectModule, MoneyPipe, QtyPipe, ThDatePipe, MaterialInput],
  templateUrl: './pr.page.html',
  styleUrls: ['../../shared/doc.scss', './pr.page.scss'],
})
export class PrPage implements OnInit {
  private readonly api = inject(PurchaseApi);
  private readonly notify = inject(Notify);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly options = inject(Options);
  readonly projects = toSignal(this.options.projects(), { initialValue: [] });
  readonly warehouses = toSignal(this.options.warehouses(), { initialValue: [] });

  readonly id = input<string>();
  readonly project = input<string>();

  readonly pr = signal<Pr | null>(null);
  readonly ready = signal(false);
  readonly dirty = signal(false);
  readonly busy = signal(false);
  readonly version = signal(0);
  readonly st = PR_STATUS;

  m: PrSave = { projectId: null, warehouseId: null, requestDate: todayIso(), requiredDate: null, notes: null, items: [] };

  readonly editable = computed(() => (this.pr() ? this.pr()!.canEdit : true));
  readonly estTotal = computed(() => {
    this.version();
    return round2(this.m.items.reduce((s, i) => s + (Number(i.quantity) || 0) * (Number(i.estUnitPrice) || 0), 0));
  });
  /** ผู้เสนอราคาต่ำสุดของแต่ละรายการ (เทียบแบบก่อน VAT) */
  readonly best = computed(() => {
    const p = this.pr();
    const out: Record<string, string> = {};
    if (!p) return out;
    for (const it of p.items) {
      let bestId: string | null = null;
      let bestPrice = Infinity;
      for (const q of p.quotes) {
        const v = this.unitEx(q, it.id!);
        if (v !== null && v < bestPrice) {
          bestPrice = v;
          bestId = q.id;
        }
      }
      if (bestId) out[it.id!] = bestId;
    }
    return out;
  });

  ngOnInit(): void {
    if (this.id() && this.id() !== 'new') {
      this.api.pr(this.id()!).subscribe({ next: (p) => this.apply(p), error: (e) => this.notify.error(e) });
    } else {
      this.m.projectId = this.project() ?? null;
      this.addItem();
      this.ready.set(true);
    }
  }

  private apply(p: Pr): void {
    this.pr.set(p);
    this.m = {
      projectId: p.projectId,
      warehouseId: p.warehouseId,
      requestDate: p.requestDate,
      requiredDate: p.requiredDate,
      notes: p.notes,
      items: p.items.map((i) => ({ ...i })),
    };
    this.dirty.set(false);
    this.version.update((v) => v + 1);
    this.ready.set(true);
  }

  unitEx(q: Quote, itemId: string): number | null {
    const v = q.prices[itemId];
    if (v === undefined || v === null) return null;
    return q.vatIncluded ? round2((v * 100) / 107) : v;
  }

  touch(): void {
    this.dirty.set(true);
    this.version.update((v) => v + 1);
  }

  addItem(): void {
    this.m.items.push({ id: null, materialId: null, materialCode: null, description: '', quantity: 1, unit: '', estUnitPrice: null, note: null });
    this.touch();
  }

  save(): void {
    const items = this.m.items.filter((i) => i.description.trim());
    if (!items.length) {
      this.notify.error(null, 'ต้องมีอย่างน้อย 1 รายการ');
      return;
    }
    const body: PrSave = {
      ...this.m,
      requiredDate: this.m.requiredDate || null,
      notes: this.m.notes || null,
      items: items.map((i) => ({
        id: i.id ?? null,
        materialId: i.materialId,
        description: i.description.trim(),
        quantity: Number(i.quantity) || 0,
        unit: i.unit || null,
        estUnitPrice: i.estUnitPrice === null || (i.estUnitPrice as unknown) === '' ? null : Number(i.estUnitPrice),
        note: i.note || null,
      })),
    };
    this.busy.set(true);
    const p = this.pr();
    this.api.savePr(p?.id ?? null, body).subscribe({
      next: (r) => {
        this.busy.set(false);
        this.notify.ok('บันทึกแล้ว');
        if (!p) this.router.navigate(['/purchase/requests', r.id], { replaceUrl: true });
        this.apply(r);
      },
      error: (e) => {
        this.busy.set(false);
        this.notify.error(e);
      },
    });
  }

  submit(): void {
    this.api.prAction(this.pr()!.id, 'submit').subscribe({ next: (p) => (this.apply(p), this.notify.ok('ส่งขออนุมัติแล้ว')), error: (e) => this.notify.error(e) });
  }

  decide(approve: boolean): void {
    prompt(this.dialog, {
      title: approve ? 'อนุมัติใบขอซื้อ' : 'ไม่อนุมัติใบขอซื้อ',
      label: approve ? 'ความเห็น (ถ้ามี)' : 'เหตุผล',
      confirmText: approve ? 'อนุมัติ' : 'ไม่อนุมัติ',
      required: !approve,
      multiline: true,
    }).subscribe((c) => {
      if (c === undefined) return;
      this.api.prAction(this.pr()!.id, approve ? 'approve' : 'reject', c).subscribe({ next: (p) => this.apply(p), error: (e) => this.notify.error(e) });
    });
  }

  cancel(): void {
    confirmAction(this.dialog, { title: 'ยกเลิกใบขอซื้อ', message: this.pr()!.docNo, confirmText: 'ยกเลิก', danger: true }).subscribe((ok) => {
      if (ok) this.api.prAction(this.pr()!.id, 'cancel').subscribe({ next: (p) => this.apply(p), error: (e) => this.notify.error(e) });
    });
  }

  addQuote(q: Quote | null): void {
    this.dialog
      .open(QuoteDialog, { data: { prId: this.pr()!.id, items: this.pr()!.items, quote: q }, maxWidth: '96vw' })
      .afterClosed()
      .subscribe((p) => p && this.apply(p));
  }

  removeQuote(q: Quote): void {
    this.api.deleteQuote(this.pr()!.id, q.id).subscribe({ next: (p) => this.apply(p), error: (e) => this.notify.error(e) });
  }

  order(q: Quote): void {
    confirmAction(this.dialog, {
      title: 'สร้างใบสั่งซื้อ',
      message: `สั่งซื้อจาก ${q.supplierName} ยอดก่อน VAT ${q.totalExVat.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท (สร้างเป็นฉบับร่างให้ตรวจก่อนส่ง)`,
      confirmText: 'สร้างใบสั่งซื้อ',
    }).subscribe((ok) => {
      if (!ok) return;
      this.api.orderFromQuote(this.pr()!.id, q.id).subscribe({ next: (po) => this.router.navigate(['/purchase/orders', po.id]), error: (e) => this.notify.error(e) });
    });
  }
}
