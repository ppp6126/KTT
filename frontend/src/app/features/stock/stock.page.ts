import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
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
import { ThDatePipe, todayIso } from '../../core/util/format';
import { MoneyPipe, QtyPipe } from '../../core/util/money';
import { MaterialInput } from '../../shared/material-input';
import { Notify } from '../../shared/notify.service';
import { Options } from '../../shared/options';
import { prompt } from '../../shared/prompt-dialog';
import { LedgerRow, OnHand, STOCK_KIND, StockApi, StockDoc, StockDocSave, Warehouse } from './stock.api';

// ======================================================================= สมุดคุมสินค้า

@Component({
  selector: 'app-ledger-dialog',
  imports: [MatDialogModule, MatButtonModule, MoneyPipe, QtyPipe, ThDatePipe],
  templateUrl: './ledger-dialog.html',
  styleUrl: './ledger-dialog.scss',
})
export class LedgerDialog implements OnInit {
  private readonly api = inject(StockApi);
  readonly d = inject<OnHand>(MAT_DIALOG_DATA);
  readonly rows = signal<LedgerRow[]>([]);
  readonly kind = STOCK_KIND;

  ngOnInit(): void {
    this.api.ledger(this.d.materialId, this.d.warehouseId).subscribe((r) => this.rows.set(r));
  }
}

// ======================================================================= เอกสารคลัง

@Component({
  selector: 'app-stock-doc-dialog',
  imports: [FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MatIconModule, MaterialInput],
  templateUrl: './stock-doc-dialog.html',
  styleUrl: './stock-doc-dialog.scss',
})
export class StockDocDialog {
  private readonly api = inject(StockApi);
  private readonly options = inject(Options);
  private readonly ref = inject(MatDialogRef<StockDocDialog, StockDoc>);
  readonly data = inject<{ kind: StockDocSave['kind']; projectId?: string; warehouseId?: string } | null>(MAT_DIALOG_DATA);
  readonly projects = toSignal(this.options.projects(), { initialValue: [] });
  readonly warehouses = toSignal(this.options.warehouses(), { initialValue: [] });
  readonly kinds: StockDocSave['kind'][] = ['issue', 'transfer', 'return', 'adjust'];
  readonly titles: Record<string, string> = { issue: 'เบิกวัสดุไปใช้ในโครงการ', transfer: 'โอนย้ายระหว่างคลัง', return: 'รับคืนวัสดุจากโครงการ', adjust: 'ปรับยอดหลังตรวจนับ' };
  readonly today = todayIso();
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  m: StockDocSave = {
    kind: this.data?.kind ?? 'issue',
    docDate: todayIso(),
    warehouseId: this.data?.warehouseId ?? '',
    toWarehouseId: null,
    projectId: this.data?.projectId ?? null,
    notes: null,
    lines: [],
  };
  lines: { materialId: string | null; code: string | null; name: string; unit: string; qty: number | null; unitCost: number | null; note: string }[] = [];

  constructor() {
    this.add();
  }

  add(): void {
    this.lines.push({ materialId: null, code: null, name: '', unit: '', qty: null, unitCost: null, note: '' });
  }

  save(): void {
    const lines = this.lines.filter((l) => l.materialId && Number(l.qty));
    if (!this.m.warehouseId || !lines.length) {
      this.error.set('กรุณาเลือกคลังและวัสดุ (จากรายการค้นหา) พร้อมจำนวน');
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    this.api
      .post({
        ...this.m,
        notes: this.m.notes || null,
        lines: lines.map((l) => ({ materialId: l.materialId!, qty: Number(l.qty), unitCost: l.unitCost === null || (l.unitCost as unknown) === '' ? null : Number(l.unitCost), note: l.note || null })),
      })
      .subscribe({
        next: (d) => this.ref.close(d),
        error: (e) => {
          this.busy.set(false);
          this.error.set(errorMessage(e));
        },
      });
  }
}

// ======================================================================= หน้าคลัง

@Component({
  selector: 'app-stock-page',
  imports: [FormsModule, MatTabsModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatCheckboxModule, MoneyPipe, QtyPipe, ThDatePipe],
  templateUrl: './stock.page.html',
  styleUrls: ['../../shared/doc.scss', './stock.page.scss'],
})
export class StockPage implements OnInit {
  private readonly api = inject(StockApi);
  private readonly notify = inject(Notify);
  private readonly dialog = inject(MatDialog);
  private readonly auth = inject(AuthService);
  readonly canWrite = this.auth.can(Perm.STOCK_WRITE);
  readonly low = input<string>();
  readonly whList = signal<Warehouse[]>([]);
  readonly warehouses = computed(() => this.whList().filter((w) => w.active));
  readonly onHand = signal<OnHand[]>([]);
  readonly docs = signal<StockDoc[]>([]);
  readonly stockValue = computed(() => this.onHand().reduce((s, r) => s + (r.value ?? 0), 0));
  readonly kind = STOCK_KIND;
  wh = '';
  q = '';
  lowOnly = false;

  ngOnInit(): void {
    this.lowOnly = this.low() === 'true';
    this.loadWarehouses();
    this.loadOnHand();
    this.loadDocs();
  }

  loadWarehouses(): void {
    this.api.warehouses().subscribe((w) => this.whList.set(w));
  }

  loadOnHand(): void {
    this.api.onHand({ warehouseId: this.wh || undefined, q: this.q.trim() || undefined, low: this.lowOnly }).subscribe({
      next: (r) => this.onHand.set(r),
      error: (e) => this.notify.error(e),
    });
  }

  loadDocs(): void {
    this.api.docs().subscribe((d) => this.docs.set(d));
  }

  ledger(r: OnHand): void {
    this.dialog.open(LedgerDialog, { data: r, maxWidth: '96vw' });
  }

  newDoc(kind: StockDocSave['kind']): void {
    this.dialog
      .open(StockDocDialog, { data: { kind, warehouseId: this.wh || this.warehouses()[0]?.id }, maxWidth: '96vw' })
      .afterClosed()
      .subscribe((d) => {
        if (!d) return;
        this.notify.ok(`บันทึก ${d.docNo} แล้ว`);
        this.loadOnHand();
        this.loadDocs();
        this.loadWarehouses();
      });
  }

  setMin(r: OnHand): void {
    prompt(this.dialog, { title: `จุดสั่งซื้อ ${r.name}`, message: r.warehouseName, label: `จำนวนขั้นต่ำ (${r.unit})`, value: String(r.minQty || ''), confirmText: 'บันทึก' }).subscribe((v) => {
      if (v === undefined) return;
      this.api.minQty(r.materialId, r.warehouseId, Number(v) || 0).subscribe({ next: () => this.loadOnHand(), error: (e) => this.notify.error(e) });
    });
  }

  editWh(w: Warehouse | null): void {
    this.dialog
      .open(WarehouseDialog, { data: w })
      .afterClosed()
      .subscribe((r) => r && this.loadWarehouses());
  }
}

@Component({
  selector: 'app-warehouse-dialog',
  imports: [FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MatCheckboxModule],
  templateUrl: './warehouse-dialog.html',
  styleUrl: './warehouse-dialog.scss',
})
export class WarehouseDialog {
  private readonly api = inject(StockApi);
  private readonly ref = inject(MatDialogRef<WarehouseDialog, Warehouse>);
  readonly projects = toSignal(inject(Options).projects(), { initialValue: [] });
  readonly w = inject<Warehouse | null>(MAT_DIALOG_DATA);
  readonly error = signal<string | null>(null);
  m = { code: this.w?.code ?? '', name: this.w?.name ?? '', projectId: this.w?.projectId ?? (null as string | null), active: this.w?.active ?? true };

  save(): void {
    this.api.saveWarehouse(this.w?.id ?? null, this.m).subscribe({ next: (r) => this.ref.close(r), error: (e) => this.error.set(errorMessage(e)) });
  }
}
