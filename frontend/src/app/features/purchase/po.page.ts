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
import { Perm } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ThDatePipe, addDaysIso, todayIso } from '../../core/util/format';
import { MoneyPipe, QtyPipe, round2 } from '../../core/util/money';
import { AttachmentPanel } from '../../shared/attachment-panel';
import { confirmAction } from '../../shared/confirm-dialog';
import { MaterialInput } from '../../shared/material-input';
import { Notify } from '../../shared/notify.service';
import { Options } from '../../shared/options';
import { prompt } from '../../shared/prompt-dialog';
import { ApApi } from '../ap/ap.api';
import { PO_STATUS, Po, PoItem, PoSave, PurchaseApi } from './purchase.api';

// ======================================================================= รับของ

@Component({
  selector: 'app-receive-dialog',
  imports: [FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatButtonModule, QtyPipe],
  templateUrl: './receive-dialog.html',
  styleUrl: './receive-dialog.scss',
})
export class ReceiveDialog {
  private readonly api = inject(PurchaseApi);
  private readonly ref = inject(MatDialogRef<ReceiveDialog, Po>);
  readonly po = inject<Po>(MAT_DIALOG_DATA);
  readonly lines = this.po.items.filter((i) => (i.remainingQty ?? 0) > 0);
  readonly qty: Record<string, number> = Object.fromEntries(this.lines.map((i) => [i.id!, i.remainingQty!]));
  readonly today = todayIso();
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  date = todayIso();
  deliveryNo = '';
  notes = '';

  save(): void {
    const lines = this.lines.map((i) => ({ poItemId: i.id!, quantity: Number(this.qty[i.id!]) || 0 })).filter((l) => l.quantity > 0);
    if (!lines.length) {
      this.error.set('กรุณาใส่จำนวนที่รับอย่างน้อย 1 รายการ');
      return;
    }
    this.busy.set(true);
    this.api.receive(this.po.id, { receiveDate: this.date, deliveryNoteNo: this.deliveryNo || null, notes: this.notes || null, lines }).subscribe({
      next: (r) => this.ref.close(r),
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }
}

// ======================================================================= หน้าใบสั่งซื้อ

@Component({
  selector: 'app-po-page',
  imports: [FormsModule, RouterLink, MatButtonModule, MatIconModule, MatMenuModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatCheckboxModule, MoneyPipe, QtyPipe, ThDatePipe, MaterialInput, AttachmentPanel],
  templateUrl: './po.page.html',
  styleUrls: ['../../shared/doc.scss', './po.page.scss'],
})
export class PoPage implements OnInit {
  private readonly api = inject(PurchaseApi);
  private readonly ap = inject(ApApi);
  private readonly notify = inject(Notify);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly options = inject(Options);
  private readonly auth = inject(AuthService);
  readonly canWrite = this.auth.can(Perm.PURCHASE_WRITE);
  readonly canStock = this.auth.can(Perm.STOCK_WRITE);
  readonly canBill = this.auth.can(Perm.AP_WRITE);
  readonly projects = toSignal(this.options.projects(), { initialValue: [] });
  readonly warehouses = toSignal(this.options.warehouses(), { initialValue: [] });
  readonly suppliers = toSignal(this.api.supplierOptions('supplier'), { initialValue: [] });

  readonly id = input<string>();
  readonly po = signal<Po | null>(null);
  readonly ready = signal(false);
  readonly dirty = signal(false);
  readonly busy = signal(false);
  readonly version = signal(0);
  readonly st = PO_STATUS;

  m: PoSave & { items: (PoItem & { materialCode?: string | null })[] } = {
    supplierId: '',
    projectId: null,
    warehouseId: null,
    orderDate: todayIso(),
    deliveryDate: addDaysIso(todayIso(), 3),
    deliveryAddress: null,
    discountAmount: 0,
    vatEnabled: true,
    creditDays: 30,
    paymentTerms: null,
    notes: null,
    items: [],
  };

  readonly editable = computed(() => (this.po() ? this.po()!.canEdit : this.canWrite));
  readonly calc = computed(() => {
    this.version();
    const subtotal = round2(this.m.items.reduce((s, i) => s + this.line(i), 0));
    const base = round2(subtotal - (Number(this.m.discountAmount) || 0));
    const vat = this.m.vatEnabled ? round2(base * 0.07) : 0;
    return { subtotal, vat, total: round2(base + vat) };
  });

  ngOnInit(): void {
    if (this.id() && this.id() !== 'new') {
      this.load();
    } else {
      this.addItem();
      this.ready.set(true);
    }
  }

  private load(): void {
    this.api.po(this.id()!).subscribe({ next: (p) => this.apply(p), error: (e) => this.notify.error(e) });
  }

  private apply(p: Po): void {
    this.po.set(p);
    this.m = {
      supplierId: p.supplierId,
      projectId: p.projectId,
      warehouseId: p.warehouseId,
      orderDate: p.orderDate,
      deliveryDate: p.deliveryDate,
      deliveryAddress: p.deliveryAddress,
      discountAmount: p.discountAmount,
      vatEnabled: p.vatEnabled,
      creditDays: p.creditDays,
      paymentTerms: p.paymentTerms,
      notes: p.notes,
      items: p.items.map((i) => ({ ...i })),
    };
    this.dirty.set(false);
    this.version.update((v) => v + 1);
    this.ready.set(true);
  }

  line(it: PoItem): number {
    return round2((Number(it.quantity) || 0) * (Number(it.unitPrice) || 0));
  }

  touch(): void {
    this.dirty.set(true);
    this.version.update((v) => v + 1);
  }

  onSupplier(): void {
    const s = this.suppliers().find((x) => x.id === this.m.supplierId);
    if (s) {
      this.m.creditDays = s.creditDays;
      this.m.vatEnabled = s.vatRegistered;
    }
  }

  addItem(): void {
    this.m.items.push({ id: null, materialId: null, materialCode: null, prItemId: null, description: '', quantity: 1, unit: '', unitPrice: 0 });
    this.touch();
  }

  save(): void {
    const items = this.m.items.filter((i) => i.description.trim());
    if (!this.m.supplierId || !items.length) {
      this.notify.error(null, 'กรุณาเลือกผู้ขายและกรอกอย่างน้อย 1 รายการ');
      return;
    }
    const body: PoSave = {
      ...this.m,
      deliveryDate: this.m.deliveryDate || null,
      deliveryAddress: this.m.deliveryAddress || null,
      discountAmount: Number(this.m.discountAmount) || 0,
      creditDays: Number(this.m.creditDays) || 0,
      paymentTerms: this.m.paymentTerms || null,
      notes: this.m.notes || null,
      items: items.map((i) => ({
        materialId: i.materialId,
        prItemId: i.prItemId,
        description: i.description.trim(),
        quantity: Number(i.quantity) || 0,
        unit: i.unit || null,
        unitPrice: Number(i.unitPrice) || 0,
      })),
    };
    this.busy.set(true);
    const p = this.po();
    this.api.savePo(p?.id ?? null, body).subscribe({
      next: (r) => {
        this.busy.set(false);
        this.notify.ok('บันทึกแล้ว');
        if (!p) this.router.navigate(['/purchase/orders', r.id], { replaceUrl: true });
        this.apply(r);
      },
      error: (e) => {
        this.busy.set(false);
        this.notify.error(e);
      },
    });
  }

  submit(): void {
    this.api.poAction(this.po()!.id, 'submit').subscribe({
      next: (p) => {
        this.apply(p);
        this.notify.ok(p.status === 'approved' ? 'ยืนยันสั่งซื้อแล้ว' : 'ส่งขออนุมัติแล้ว');
      },
      error: (e) => this.notify.error(e),
    });
  }

  decide(approve: boolean): void {
    prompt(this.dialog, { title: approve ? 'อนุมัติใบสั่งซื้อ' : 'ไม่อนุมัติ (ส่งกลับแก้ไข)', label: 'ความเห็น', confirmText: approve ? 'อนุมัติ' : 'ส่งกลับ', required: !approve, multiline: true }).subscribe((c) => {
      if (c === undefined) return;
      this.api.poAction(this.po()!.id, approve ? 'approve' : 'reject', c).subscribe({ next: (p) => this.apply(p), error: (e) => this.notify.error(e) });
    });
  }

  act(action: 'cancel' | 'close'): void {
    confirmAction(this.dialog, {
      title: action === 'cancel' ? 'ยกเลิกใบสั่งซื้อ' : 'ปิดใบสั่งซื้อ',
      message: action === 'cancel' ? 'แจ้งผู้ขายด้วยว่ายกเลิกคำสั่งซื้อ' : 'รายการที่ยังไม่ได้รับจะไม่รับเพิ่มอีก',
      confirmText: action === 'cancel' ? 'ยกเลิกใบสั่งซื้อ' : 'ปิดใบสั่งซื้อ',
      danger: action === 'cancel',
    }).subscribe((ok) => ok && this.api.poAction(this.po()!.id, action).subscribe({ next: (p) => this.apply(p), error: (e) => this.notify.error(e) }));
  }

  remove(): void {
    confirmAction(this.dialog, { title: 'ลบฉบับร่าง', message: this.po()!.docNo, confirmText: 'ลบ', danger: true }).subscribe(
      (ok) => ok && this.api.deletePo(this.po()!.id).subscribe({ next: () => this.router.navigate(['/purchase']), error: (e) => this.notify.error(e) }),
    );
  }

  receive(): void {
    this.dialog
      .open(ReceiveDialog, { data: this.po(), maxWidth: '96vw' })
      .afterClosed()
      .subscribe((p) => {
        if (p) {
          this.apply(p);
          this.notify.ok('บันทึกรับของแล้ว');
        }
      });
  }

  voidGr(id: string): void {
    confirmAction(this.dialog, { title: 'ยกเลิกใบรับสินค้า', message: 'สต็อกจะถูกหักคืน (ต้องยังไม่ถูกเบิกออก)', confirmText: 'ยกเลิกใบรับ', danger: true }).subscribe(
      (ok) => ok && this.api.voidReceipt(id).subscribe({ next: (p) => this.apply(p), error: (e) => this.notify.error(e) }),
    );
  }

  bill(): void {
    this.ap.billFromPo(this.po()!.id).subscribe({ next: (b) => this.router.navigate(['/ap/bills', b.id]), error: (e) => this.notify.error(e) });
  }
}
