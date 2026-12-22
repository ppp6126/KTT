import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Router, RouterLink } from '@angular/router';
import { Perm } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ThDatePipe, todayIso } from '../../core/util/format';
import { MoneyPipe, round2 } from '../../core/util/money';
import { confirmAction } from '../../shared/confirm-dialog';
import { Notify } from '../../shared/notify.service';
import { prompt } from '../../shared/prompt-dialog';
import { Contract, ContractsApi, VO_STATUS, Vo, VoItem, VoSave } from './contracts.api';

/** งานเพิ่ม-ลด: รายการติดลบได้ (งานลด) ; ส่งขออนุมัติ → ผู้มีสิทธิ์ contract.approve อนุมัติ */
@Component({
  selector: 'app-change-order-page',
  imports: [FormsModule, RouterLink, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule, MatCheckboxModule, MoneyPipe, ThDatePipe],
  templateUrl: './change-order.page.html',
  styleUrl: './change-order.page.scss',
})
export class ChangeOrderPage implements OnInit {
  private readonly api = inject(ContractsApi);
  private readonly notify = inject(Notify);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  readonly auth = inject(AuthService);
  readonly Perm = Perm;
  readonly canCost = this.auth.can(Perm.COST_VIEW);

  readonly id = input<string>();
  /** ?contract= สำหรับ VO ใหม่ */
  readonly contract = input<string>();

  readonly vo = signal<Vo | null>(null);
  readonly contractInfo = signal<Contract | null>(null);
  readonly ready = signal(false);
  readonly dirty = signal(false);
  readonly busy = signal(false);
  readonly version = signal(0);
  readonly st = VO_STATUS;

  m: VoSave = {
    title: '',
    reason: '',
    requestedByCustomer: true,
    issueDate: todayIso(),
    daysExtension: 0,
    customerApprovedAt: '',
    items: [{ description: '', quantity: 1, unit: 'งาน', unitPrice: 0, unitCost: null }],
  };

  readonly editable = computed(() => (this.vo() ? this.vo()!.editable : this.auth.can(Perm.CONTRACT_WRITE)));
  readonly contractId = computed(() => this.vo()?.contractId ?? this.contract() ?? '');
  readonly contractNo = computed(() => this.vo()?.contractNo ?? this.contractInfo()?.docNo ?? '');
  readonly projectName = computed(() => this.vo()?.projectName ?? this.contractInfo()?.projectName ?? '');
  readonly total = computed(() => {
    this.version();
    return round2(this.m.items.reduce((s, it) => s + this.line(it), 0));
  });
  readonly costTotal = computed(() => {
    this.version();
    const withCost = this.m.items.filter((i) => i.unitCost !== null && (i.unitCost as unknown) !== '');
    return withCost.length ? round2(withCost.reduce((s, i) => s + round2((Number(i.quantity) || 0) * (Number(i.unitCost) || 0)), 0)) : null;
  });

  ngOnInit(): void {
    if (this.id() && this.id() !== 'new') {
      this.api.vo(this.id()!).subscribe({ next: (v) => this.apply(v), error: (e) => this.notify.error(e) });
    } else if (this.contract()) {
      this.api.get(this.contract()!).subscribe({
        next: (c) => {
          this.contractInfo.set(c);
          this.ready.set(true);
        },
        error: (e) => this.notify.error(e),
      });
    }
  }

  private apply(v: Vo): void {
    this.vo.set(v);
    this.m = {
      title: v.title,
      reason: v.reason ?? '',
      requestedByCustomer: v.requestedByCustomer,
      issueDate: v.issueDate,
      daysExtension: v.daysExtension,
      customerApprovedAt: v.customerApprovedAt ?? '',
      items: v.items.map((i) => ({ ...i })),
    };
    this.dirty.set(false);
    this.version.update((x) => x + 1);
    this.ready.set(true);
  }

  line(it: VoItem): number {
    return round2((Number(it.quantity) || 0) * (Number(it.unitPrice) || 0));
  }

  touch(): void {
    this.dirty.set(true);
    this.version.update((x) => x + 1);
  }

  save(): void {
    const items = this.m.items.filter((i) => i.description.trim());
    if (!this.m.title.trim() || !items.length) {
      this.notify.error(null, 'กรุณากรอกหัวข้อและอย่างน้อย 1 รายการ');
      return;
    }
    const body: VoSave = {
      ...this.m,
      title: this.m.title.trim(),
      reason: this.m.reason || null,
      daysExtension: Number(this.m.daysExtension) || 0,
      customerApprovedAt: this.m.customerApprovedAt || null,
      items: items.map((i) => ({
        id: i.id,
        description: i.description.trim(),
        quantity: Number(i.quantity) || 0,
        unit: i.unit || null,
        unitPrice: Number(i.unitPrice) || 0,
        unitCost: i.unitCost === null || (i.unitCost as unknown) === '' ? null : Number(i.unitCost),
      })),
    };
    this.busy.set(true);
    const v = this.vo();
    (v ? this.api.updateVo(v.id, body) : this.api.createVo(this.contract()!, body)).subscribe({
      next: (r) => {
        this.busy.set(false);
        this.notify.ok('บันทึกแล้ว');
        if (!v) this.router.navigate(['/change-orders', r.id], { replaceUrl: true });
        this.apply(r);
      },
      error: (e) => {
        this.busy.set(false);
        this.notify.error(e);
      },
    });
  }

  submit(): void {
    this.api.voAction(this.vo()!.id, 'submit').subscribe({
      next: (v) => {
        this.apply(v);
        this.notify.ok('ส่งขออนุมัติแล้ว');
      },
      error: (e) => this.notify.error(e),
    });
  }

  decide(approve: boolean): void {
    prompt(this.dialog, {
      title: approve ? 'อนุมัติงานเพิ่ม-ลด' : 'ไม่อนุมัติงานเพิ่ม-ลด',
      message: approve ? 'มูลค่าสัญญาจะปรับตาม และถ้าเป็นงานเพิ่มจะสร้างงวดเรียกเก็บเงินให้อัตโนมัติ' : undefined,
      label: 'ความเห็น',
      confirmText: approve ? 'อนุมัติ' : 'ไม่อนุมัติ',
      required: !approve,
      multiline: true,
    }).subscribe((comment) => {
      if (comment === undefined) return;
      this.api.voAction(this.vo()!.id, approve ? 'approve' : 'reject', { comment, createMilestone: true }).subscribe({
        next: (v) => this.apply(v),
        error: (e) => this.notify.error(e),
      });
    });
  }

  cancelVo(): void {
    confirmAction(this.dialog, { title: 'ยกเลิกงานเพิ่ม-ลด', message: `ยกเลิก ${this.vo()!.docNo}`, confirmText: 'ยกเลิก VO', danger: true }).subscribe((ok) => {
      if (!ok) return;
      this.api.voAction(this.vo()!.id, 'cancel').subscribe({ next: (v) => this.apply(v), error: (e) => this.notify.error(e) });
    });
  }
}
