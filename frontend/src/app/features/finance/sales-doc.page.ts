import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';
import { ThDatePipe, TaxIdPipe, addDaysIso, todayIso } from '../../core/util/format';
import { MoneyPipe, QtyPipe } from '../../core/util/money';
import { confirmAction } from '../../shared/confirm-dialog';
import { CustomerPicker } from '../../shared/lookups';
import { Notify } from '../../shared/notify.service';
import { prompt } from '../../shared/prompt-dialog';
import { computeFinance } from './finance-calc';
import { BillingNoteDialog, CreditNoteDialog, PaymentDialog } from './finance-dialogs';
import { DOC_STATUS, DOC_TYPE, DocItem, FinanceApi, InvoiceSave, KIND, PAY_METHOD, SalesDoc } from './finance.api';

@Component({
  selector: 'app-sales-doc-page',
  imports: [FormsModule, RouterLink, MatButtonModule, MatIconModule, MatMenuModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatCheckboxModule, MoneyPipe, QtyPipe, ThDatePipe, TaxIdPipe, CustomerPicker],
  templateUrl: './sales-doc.page.html',
  styleUrl: './sales-doc.page.scss',
})
export class SalesDocPage implements OnInit {
  private readonly api = inject(FinanceApi);
  private readonly notify = inject(Notify);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);

  readonly id = input<string>();
  /** ?customer= สำหรับใบแจ้งหนี้ใหม่ */
  readonly customer = input<string>();
  readonly project = input<string>();

  readonly doc = signal<SalesDoc | null>(null);
  readonly ready = signal(false);
  readonly dirty = signal(false);
  readonly busy = signal(false);
  readonly version = signal(0);
  readonly ds = DOC_STATUS;
  readonly dt = DOC_TYPE;
  readonly kind = KIND;
  readonly pm = PAY_METHOD;

  m: InvoiceSave & { customerId: string | null } = {
    docType: 'invoice',
    customerId: null,
    contractId: null,
    projectId: null,
    kind: 'normal',
    docDate: todayIso(),
    dueDate: addDaysIso(todayIso(), 30),
    customerName: null,
    customerAddress: null,
    customerTaxId: null,
    customerBranchNo: null,
    discountAmount: 0,
    advanceDeduct: 0,
    vatEnabled: true,
    vatPct: 7,
    retentionPct: 0,
    whtPct: 0,
    notes: null,
    items: [{ description: '', quantity: 1, unit: 'งาน', unitPrice: 0, milestoneId: null }],
  };

  readonly isDraft = computed(() => this.doc()?.status === 'draft');
  readonly editable = computed(() => (this.doc() ? this.doc()!.canEdit : true));
  readonly title = computed(() => (this.doc() ? DOC_TYPE[this.doc()!.docType].label : 'ใบแจ้งหนี้ใหม่') + (this.isDraft() ? ' (ร่าง)' : ''));
  readonly calc = computed(() => {
    this.version();
    return computeFinance({
      lines: this.m.items.map((i) => ({ quantity: Number(i.quantity) || 0, unitPrice: Number(i.unitPrice) || 0 })),
      discountAmount: Number(this.m.discountAmount) || 0,
      advanceDeduct: Number(this.m.advanceDeduct) || 0,
      vatEnabled: this.m.vatEnabled,
      vatPct: Number(this.m.vatPct) || 0,
      retentionPct: Number(this.m.retentionPct) || 0,
      whtPct: Number(this.m.whtPct) || 0,
    });
  });

  ngOnInit(): void {
    if (this.id() && this.id() !== 'new') {
      this.load(this.id()!);
    } else {
      this.m.customerId = this.customer() ?? null;
      this.m.projectId = this.project() ?? null;
      this.ready.set(true);
    }
  }

  private load(id: string): void {
    this.api.get(id).subscribe({ next: (d) => this.apply(d), error: (e) => this.notify.error(e) });
  }

  private apply(d: SalesDoc): void {
    this.doc.set(d);
    if (d.canEdit) {
      this.m = {
        docType: d.docType as 'invoice' | 'invoice_tax',
        customerId: d.customerId,
        contractId: d.contractId,
        projectId: d.projectId,
        kind: d.kind,
        docDate: d.docDate,
        dueDate: d.dueDate,
        customerName: d.customerName,
        customerAddress: d.customerAddress,
        customerTaxId: d.customerTaxId,
        customerBranchNo: d.customerBranchNo,
        discountAmount: d.discountAmount,
        advanceDeduct: d.advanceDeduct,
        vatEnabled: d.vatEnabled,
        vatPct: d.vatEnabled ? d.vatPct : 7,
        retentionPct: d.retentionPct,
        whtPct: Number(d.whtPct),
        notes: d.notes,
        items: d.items.map((i) => ({ ...i })),
      };
    }
    this.dirty.set(false);
    this.version.update((v) => v + 1);
    this.ready.set(true);
  }

  touch(): void {
    this.dirty.set(true);
    this.version.update((v) => v + 1);
  }

  save(): void {
    const items: DocItem[] = this.m.items
      .filter((i) => i.description.trim())
      .map((i) => ({ description: i.description.trim(), quantity: Number(i.quantity) || 0, unit: i.unit || null, unitPrice: Number(i.unitPrice) || 0, milestoneId: i.milestoneId }));
    if (!items.length) {
      this.notify.error(null, 'ต้องมีอย่างน้อย 1 รายการ');
      return;
    }
    if (!this.doc() && !this.m.customerId && !this.m.projectId) {
      this.notify.error(null, 'กรุณาเลือกลูกค้า');
      return;
    }
    const body: InvoiceSave = {
      ...this.m,
      dueDate: this.m.dueDate || null,
      discountAmount: Number(this.m.discountAmount) || 0,
      advanceDeduct: Number(this.m.advanceDeduct) || 0,
      vatPct: Number(this.m.vatPct) || 0,
      retentionPct: Number(this.m.retentionPct) || 0,
      notes: this.m.notes || null,
      items,
    };
    this.busy.set(true);
    const d = this.doc();
    (d ? this.api.updateInvoice(d.id, body) : this.api.createInvoice(body)).subscribe({
      next: (r) => {
        this.busy.set(false);
        this.notify.ok('บันทึกแล้ว');
        if (!d) this.router.navigate(['/finance/docs', r.id], { replaceUrl: true });
        this.apply(r);
      },
      error: (e) => {
        this.busy.set(false);
        this.notify.error(e);
      },
    });
  }

  issue(): void {
    const d = this.doc()!;
    confirmAction(this.dialog, {
      title: 'ออกเอกสาร',
      message: `ออก${DOC_TYPE[d.docType].label} ยอด ${d.totalAmount.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท เมื่อออกแล้วแก้ไขไม่ได้ (ต้องยกเลิกแล้วออกใหม่)`,
      confirmText: 'ออกเอกสาร',
    }).subscribe((ok) => {
      if (!ok) return;
      this.api.issue(d.id).subscribe({
        next: (r) => {
          this.apply(r);
          this.notify.ok(`ออกเอกสารเลขที่ ${r.docNo} แล้ว`);
        },
        error: (e) => this.notify.error(e),
      });
    });
  }

  pay(): void {
    this.dialog
      .open(PaymentDialog, { data: this.doc() })
      .afterClosed()
      .subscribe((r: SalesDoc | undefined) => {
        if (!r) return;
        this.notify.ok(`ออก${DOC_TYPE[r.docType].label} ${r.docNo} แล้ว`);
        this.load(this.doc()!.id);
      });
  }

  billingNote(): void {
    const d = this.doc()!;
    this.dialog
      .open(BillingNoteDialog, { data: { customerId: d.customerId, invoiceIds: [d.id] }, maxWidth: '96vw' })
      .afterClosed()
      .subscribe((r) => r && this.router.navigate(['/finance/docs', r.id]));
  }

  creditNote(): void {
    this.dialog
      .open(CreditNoteDialog, { data: this.doc() })
      .afterClosed()
      .subscribe((r) => r && this.router.navigate(['/finance/docs', r.id]));
  }

  voidDoc(): void {
    prompt(this.dialog, {
      title: 'ยกเลิกเอกสาร',
      message: 'เอกสารยังอยู่ในระบบพร้อมเลขที่เดิมและสถานะ "ยกเลิก" (ต้องเก็บต้นฉบับทุกฉบับไว้ตรวจสอบ)',
      label: 'เหตุผล',
      confirmText: 'ยกเลิกเอกสาร',
      required: true,
      multiline: true,
    }).subscribe((reason) => {
      if (!reason) return;
      this.api.void(this.doc()!.id, reason).subscribe({ next: (r) => this.apply(r), error: (e) => this.notify.error(e) });
    });
  }

  remove(): void {
    confirmAction(this.dialog, { title: 'ลบฉบับร่าง', message: 'ลบเอกสารฉบับร่างนี้', confirmText: 'ลบ', danger: true }).subscribe((ok) => {
      if (!ok) return;
      this.api.delete(this.doc()!.id).subscribe({
        next: () => this.router.navigate(['/finance/docs']),
        error: (e) => this.notify.error(e),
      });
    });
  }
}
