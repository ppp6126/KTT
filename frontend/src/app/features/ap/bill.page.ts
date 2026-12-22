import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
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
import { Perm } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ThDatePipe, addDaysIso, todayIso } from '../../core/util/format';
import { MoneyPipe, round2 } from '../../core/util/money';
import { AttachmentPanel } from '../../shared/attachment-panel';
import { confirmAction } from '../../shared/confirm-dialog';
import { Notify } from '../../shared/notify.service';
import { Options } from '../../shared/options';
import { prompt } from '../../shared/prompt-dialog';
import { PurchaseApi, SupplierOption } from '../purchase/purchase.api';
import { PvDialog } from './ap-list.page';
import { ApApi, BILL_STATUS, Bill, BillItem, BillSave, COST_CATEGORY, PV_STATUS } from './ap.api';

@Component({
  selector: 'app-bill-page',
  imports: [FormsModule, RouterLink, MatButtonModule, MatIconModule, MatMenuModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatCheckboxModule, MoneyPipe, ThDatePipe, AttachmentPanel],
  templateUrl: './bill.page.html',
  styleUrls: ['../../shared/doc.scss', './bill.page.scss'],
})
export class BillPage implements OnInit {
  private readonly api = inject(ApApi);
  private readonly notify = inject(Notify);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly auth = inject(AuthService);
  readonly canWrite = this.auth.can(Perm.AP_WRITE);
  readonly projects = toSignal(inject(Options).projects(), { initialValue: [] });
  private readonly supplierList = toSignal(inject(PurchaseApi).supplierOptions(), { initialValue: [] as SupplierOption[] });
  readonly suppliers = computed(() => this.supplierList());
  readonly id = input<string>();
  readonly bill = signal<Bill | null>(null);
  readonly ready = signal(false);
  readonly dirty = signal(false);
  readonly busy = signal(false);
  readonly version = signal(0);
  readonly st = BILL_STATUS;
  readonly pst = PV_STATUS;
  readonly cats = Object.entries(COST_CATEGORY);
  readonly whtRates = [0, 1, 2, 3, 5];

  m: BillSave = this.blank();

  readonly editable = computed(() => (this.bill() ? this.bill()!.canEdit : this.canWrite));
  readonly calc = computed(() => {
    this.version();
    const subtotal = round2(this.m.items.reduce((s, i) => s + this.line(i), 0));
    const vat = this.m.vatEnabled ? round2(subtotal * 0.07) : 0;
    const total = round2(subtotal + vat);
    const wht = round2((subtotal * Number(this.m.whtPct)) / 100);
    const net = round2(total - wht - (Number(this.m.retentionAmount) || 0));
    return { subtotal, vat, total, wht, net };
  });

  private blank(): BillSave {
    return {
      supplierId: '',
      supplierInvoiceNo: null,
      taxInvoice: true,
      billDate: todayIso(),
      dueDate: addDaysIso(todayIso(), 30),
      taxPeriod: todayIso().slice(0, 7),
      projectId: null,
      poId: null,
      category: 'other',
      vatEnabled: true,
      whtPct: 0,
      retentionAmount: 0,
      notes: null,
      items: [{ description: '', quantity: 1, unit: '', unitPrice: 0 }],
    };
  }

  ngOnInit(): void {
    const id = this.id();
    if (!id || id === 'new') {
      this.ready.set(true);
      return;
    }
    this.load(id);
  }

  private load(id: string): void {
    this.api.bill(id).subscribe({
      next: (b) => this.set(b),
      error: (e) => {
        this.notify.error(e);
        this.router.navigateByUrl('/ap');
      },
    });
  }

  private set(b: Bill): void {
    this.bill.set(b);
    this.m = {
      supplierId: b.supplierId,
      supplierInvoiceNo: b.supplierInvoiceNo,
      taxInvoice: b.taxInvoice,
      billDate: b.billDate,
      dueDate: b.dueDate,
      taxPeriod: b.taxPeriod,
      projectId: b.projectId,
      poId: b.poId,
      category: b.category,
      vatEnabled: b.vatEnabled,
      whtPct: b.whtPct,
      retentionAmount: b.retentionAmount,
      notes: b.notes,
      items: b.items.map((i) => ({ ...i })),
    };
    this.dirty.set(false);
    this.ready.set(true);
    this.version.update((v) => v + 1);
  }

  line(i: BillItem): number {
    return round2((Number(i.quantity) || 0) * (Number(i.unitPrice) || 0));
  }

  touch(): void {
    this.dirty.set(true);
    this.version.update((v) => v + 1);
  }

  onSupplier(): void {
    const s = this.supplierList().find((x) => x.id === this.m.supplierId);
    if (!s) return;
    this.m.vatEnabled = s.vatRegistered;
    this.m.taxInvoice = s.vatRegistered;
    this.m.dueDate = addDaysIso(this.m.billDate, s.creditDays);
    if (s.kind === 'subcontractor') {
      this.m.category = 'subcontract';
      this.m.whtPct = 3;
    }
  }

  onDate(): void {
    if (this.m.billDate) this.m.taxPeriod = this.m.billDate.slice(0, 7);
  }

  save(): void {
    const items = this.m.items.filter((i) => i.description.trim());
    if (!this.m.supplierId || !items.length) {
      this.notify.error('กรุณาเลือกเจ้าหนี้และใส่รายการอย่างน้อย 1 รายการ');
      return;
    }
    this.busy.set(true);
    const body: BillSave = {
      ...this.m,
      supplierInvoiceNo: this.m.supplierInvoiceNo || null,
      dueDate: this.m.dueDate || null,
      taxPeriod: this.m.taxInvoice && this.m.vatEnabled ? this.m.taxPeriod || null : null,
      whtPct: Number(this.m.whtPct) || 0,
      retentionAmount: Number(this.m.retentionAmount) || 0,
      notes: this.m.notes || null,
      items: items.map((i) => ({ description: i.description.trim(), quantity: Number(i.quantity) || 0, unit: i.unit || null, unitPrice: Number(i.unitPrice) || 0 })),
    };
    this.api.saveBill(this.bill()?.id ?? null, body).subscribe({
      next: (b) => {
        this.busy.set(false);
        this.notify.ok('บันทึกแล้ว');
        if (!this.bill()) this.router.navigate(['/ap/bills', b.id], { replaceUrl: true });
        this.set(b);
      },
      error: (e) => {
        this.busy.set(false);
        this.notify.error(e);
      },
    });
  }

  approve(): void {
    const b = this.bill()!;
    confirmAction(this.dialog, { title: 'อนุมัติตั้งหนี้', message: `อนุมัติ ${b.docNo} ยอดจ่ายสุทธิ ${b.netPayable.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท?`, confirmText: 'อนุมัติ' }).subscribe(
      (ok) => ok && this.api.approveBill(b.id).subscribe({ next: (r) => this.set(r), error: (e) => this.notify.error(e) }),
    );
  }

  pay(b: Bill): void {
    this.dialog
      .open(PvDialog, { data: { supplierId: b.supplierId, billId: b.id }, maxWidth: '96vw' })
      .afterClosed()
      .subscribe((r) => r && this.router.navigate(['/ap/vouchers', r.id]));
  }

  voidBill(): void {
    prompt(this.dialog, { title: 'ยกเลิกใบตั้งหนี้', label: 'เหตุผล', confirmText: 'ยกเลิกเอกสาร', required: true }).subscribe((v) => {
      if (!v) return;
      this.api.voidBill(this.bill()!.id, v).subscribe({ next: (r) => this.set(r), error: (e) => this.notify.error(e) });
    });
  }

  remove(): void {
    confirmAction(this.dialog, { title: 'ลบฉบับร่าง', message: 'ลบใบตั้งหนี้ฉบับร่างนี้?', confirmText: 'ลบ', danger: true }).subscribe((ok) => {
      if (!ok) return;
      this.api.deleteBill(this.bill()!.id).subscribe({ next: () => this.router.navigateByUrl('/ap'), error: (e) => this.notify.error(e) });
    });
  }
}
