import { Component, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatTabsModule } from '@angular/material/tabs';
import { Subject, debounceTime } from 'rxjs';
import { errorMessage } from '../../core/api/api-error';
import { Perm } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ThDatePipe, TaxIdPipe, todayIso } from '../../core/util/format';
import { MoneyPipe } from '../../core/util/money';
import { AttachmentPanel } from '../../shared/attachment-panel';
import { confirmAction } from '../../shared/confirm-dialog';
import { Notify } from '../../shared/notify.service';
import { PurchaseApi, SUPPLIER_KIND, Supplier, SupplierRow, SupplierSave } from './purchase.api';

@Component({
  selector: 'app-supplier-dialog',
  imports: [FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MatCheckboxModule, MatIconModule, MatTabsModule, ThDatePipe, AttachmentPanel],
  templateUrl: './supplier-dialog.html',
  styleUrl: './supplier-dialog.scss',
})
export class SupplierDialog {
  private readonly api = inject(PurchaseApi);
  private readonly ref = inject(MatDialogRef<SupplierDialog, Supplier | 'deleted'>);
  private readonly dialog = inject(MatDialog);
  private readonly auth = inject(AuthService);
  s = inject<Supplier | null>(MAT_DIALOG_DATA);
  readonly canEdit = this.auth.can(Perm.PURCHASE_WRITE) || this.auth.can(Perm.AP_WRITE) || this.auth.can(Perm.SUBCONTRACT_WRITE);
  readonly canEvaluate = this.auth.can(Perm.PURCHASE_WRITE) || this.auth.can(Perm.PROJECT_WRITE);
  readonly kinds = Object.entries(SUPPLIER_KIND);
  readonly criteria: [('quality' | 'delivery' | 'price' | 'service'), string][] = [['quality', 'คุณภาพ'], ['delivery', 'ตรงเวลา'], ['price', 'ราคา'], ['service', 'บริการ']];
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  ev = { quality: 4, delivery: 4, price: 4, service: 4, comment: '' };
  m: SupplierSave = {
    code: this.s?.code ?? '',
    name: this.s?.name ?? '',
    kind: this.s?.kind ?? 'supplier',
    personType: this.s?.personType ?? 'company',
    taxId: this.s?.taxId ?? '',
    branchNo: this.s?.branchNo ?? '',
    address: this.s?.address ?? '',
    phone: this.s?.phone ?? '',
    email: this.s?.email ?? '',
    contactName: this.s?.contactName ?? '',
    category: this.s?.category ?? '',
    creditDays: this.s?.creditDays ?? 30,
    vatRegistered: this.s?.vatRegistered ?? true,
    bankName: this.s?.bankName ?? '',
    bankAccount: this.s?.bankAccount ?? '',
    notes: this.s?.notes ?? '',
    active: this.s?.active ?? true,
  };

  save(): void {
    this.busy.set(true);
    this.error.set(null);
    const body = { ...this.m, code: this.m.code?.trim() || null, creditDays: Number(this.m.creditDays) || 0 };
    this.api.saveSupplier(this.s?.id ?? null, body).subscribe({
      next: (r) => this.ref.close(r),
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }

  evaluate(): void {
    this.api.evaluate(this.s!.id, { projectId: null, evalDate: todayIso(), ...this.ev, comment: this.ev.comment || null }).subscribe({
      next: (r) => (this.s = r),
      error: (e) => this.error.set(errorMessage(e)),
    });
  }

  remove(): void {
    confirmAction(this.dialog, { title: 'ลบผู้ขาย', message: `ลบ ${this.s!.name}`, confirmText: 'ลบ', danger: true }).subscribe((ok) => {
      if (!ok) return;
      this.api.deleteSupplier(this.s!.id).subscribe({ next: () => this.ref.close('deleted'), error: (e) => this.error.set(errorMessage(e)) });
    });
  }
}

@Component({
  selector: 'app-suppliers-page',
  imports: [FormsModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatPaginatorModule, MoneyPipe, TaxIdPipe],
  templateUrl: './suppliers.page.html',
  styleUrl: '../../shared/doc.scss',
})
export class SuppliersPage implements OnInit {
  private readonly api = inject(PurchaseApi);
  private readonly notify = inject(Notify);
  private readonly dialog = inject(MatDialog);
  private readonly auth = inject(AuthService);
  readonly canEdit = this.auth.can(Perm.PURCHASE_WRITE) || this.auth.can(Perm.AP_WRITE) || this.auth.can(Perm.SUBCONTRACT_WRITE);
  readonly kinds = SUPPLIER_KIND;
  readonly rows = signal<SupplierRow[]>([]);
  readonly total = signal(0);
  readonly search$ = new Subject<void>();
  q = '';
  kind = '';
  page = 0;
  size = 20;

  constructor() {
    this.search$.pipe(debounceTime(300), takeUntilDestroyed()).subscribe(() => {
      this.page = 0;
      this.load();
    });
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.suppliers({ q: this.q.trim(), kind: this.kind, page: this.page, size: this.size }).subscribe({
      next: (r) => {
        this.rows.set(r.items);
        this.total.set(r.total);
      },
      error: (e) => this.notify.error(e),
    });
  }

  onPage(e: PageEvent): void {
    this.page = e.pageIndex;
    this.size = e.pageSize;
    this.load();
  }

  openId(id: string): void {
    this.api.supplier(id).subscribe({ next: (s) => this.open(s), error: (e) => this.notify.error(e) });
  }

  open(s: Supplier | null): void {
    this.dialog
      .open(SupplierDialog, { data: s, maxWidth: '96vw' })
      .afterClosed()
      .subscribe((r) => r && this.load());
  }
}
