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
import { ThDatePipe, todayIso } from '../../core/util/format';
import { MoneyPipe, round2 } from '../../core/util/money';
import { AttachmentPanel } from '../../shared/attachment-panel';
import { confirmAction } from '../../shared/confirm-dialog';
import { Notify } from '../../shared/notify.service';
import { Options } from '../../shared/options';
import { prompt } from '../../shared/prompt-dialog';
import { BILL_STATUS } from '../ap/ap.api';
import { PurchaseApi } from '../purchase/purchase.api';
import { CLAIM_STATUS, SC_STATUS, Sc, ScRow, ScSave, SubcontractApi } from './subcontract.api';

// ======================================================================= ฟอร์มสัญญาจ้างช่วง

@Component({
  selector: 'app-sc-dialog',
  imports: [FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MatCheckboxModule],
  templateUrl: './sc-dialog.html',
  styleUrl: './sc-dialog.scss',
})
export class ScDialog {
  private readonly api = inject(SubcontractApi);
  private readonly ref = inject(MatDialogRef<ScDialog, Sc>);
  readonly projects = toSignal(inject(Options).projects(), { initialValue: [] });
  readonly subs = toSignal(inject(PurchaseApi).supplierOptions('subcontractor'), { initialValue: [] });
  readonly data = inject<{ sc?: Sc; projectId?: string } | null>(MAT_DIALOG_DATA);
  readonly sc = this.data?.sc ?? null;
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  m: ScSave = {
    projectId: this.sc?.projectId ?? this.data?.projectId ?? '',
    supplierId: this.sc?.supplierId ?? '',
    title: this.sc?.title ?? '',
    scope: this.sc?.scope ?? null,
    amount: this.sc?.amount ?? 0,
    vatEnabled: this.sc?.vatEnabled ?? true,
    retentionPct: this.sc?.retentionPct ?? 5,
    whtPct: this.sc?.whtPct ?? 3,
    startDate: this.sc?.startDate ?? todayIso(),
    endDate: this.sc?.endDate ?? null,
    notes: this.sc?.notes ?? null,
  };

  save(): void {
    this.busy.set(true);
    this.api.save(this.sc?.id ?? null, { ...this.m, amount: Number(this.m.amount) || 0, retentionPct: Number(this.m.retentionPct) || 0, endDate: this.m.endDate || null, scope: this.m.scope || null, notes: this.m.notes || null }).subscribe({
      next: (r) => this.ref.close(r),
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }
}

// ======================================================================= รายการ

@Component({
  selector: 'app-subcontract-list',
  imports: [FormsModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatSelectModule, MoneyPipe, ThDatePipe],
  templateUrl: './subcontract-list.html',
  styleUrl: '../../shared/doc.scss',
})
export class SubcontractList implements OnInit {
  private readonly api = inject(SubcontractApi);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(Notify);
  readonly canWrite = inject(AuthService).can(Perm.SUBCONTRACT_WRITE);
  readonly projects = toSignal(inject(Options).projects(), { initialValue: [] });
  readonly rows = signal<ScRow[]>([]);
  readonly st = SC_STATUS;
  readonly statuses = Object.entries(SC_STATUS);
  projectId = '';
  status = '';

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.list(this.projectId || undefined, this.status || undefined).subscribe({ next: (r) => this.rows.set(r), error: (e) => this.notify.error(e) });
  }

  open(r: ScRow): void {
    this.router.navigate(['/subcontracts', r.id]);
  }

  create(): void {
    this.dialog
      .open(ScDialog, { data: { projectId: this.projectId || undefined }, maxWidth: '96vw' })
      .afterClosed()
      .subscribe((r) => r && this.router.navigate(['/subcontracts', r.id]));
  }
}

// ======================================================================= เบิกงวด

@Component({
  selector: 'app-claim-dialog',
  imports: [FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatButtonModule, MoneyPipe],
  templateUrl: './claim-dialog.html',
  styleUrl: './claim-dialog.scss',
})
export class ClaimDialog {
  private readonly api = inject(SubcontractApi);
  private readonly ref = inject(MatDialogRef<ClaimDialog, Sc>);
  readonly sc = inject<Sc>(MAT_DIALOG_DATA);
  readonly remaining = round2(this.sc.amount - this.sc.claimed);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  m = { claimDate: todayIso(), description: '', progressPct: null as number | null, amount: 0 };

  fromPct(): void {
    const p = Number(this.m.progressPct);
    if (p > 0) this.m.amount = Math.max(0, round2((this.sc.amount * p) / 100 - this.sc.claimed));
  }

  ret = () => round2((Number(this.m.amount) * this.sc.retentionPct) / 100);
  wht = () => round2((Number(this.m.amount) * this.sc.whtPct) / 100);
  vat = () => (this.sc.vatEnabled ? round2((Number(this.m.amount) * this.sc.vatPct) / 100) : 0);
  net = () => round2(Number(this.m.amount) + this.vat() - this.ret() - this.wht());

  save(): void {
    this.busy.set(true);
    this.api.addClaim(this.sc.id, { ...this.m, amount: Number(this.m.amount), progressPct: this.m.progressPct === null || (this.m.progressPct as unknown) === '' ? null : Number(this.m.progressPct) }).subscribe({
      next: (r) => this.ref.close(r),
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }
}

// ======================================================================= หน้าสัญญา

@Component({
  selector: 'app-subcontract-page',
  imports: [RouterLink, MatButtonModule, MatIconModule, MatMenuModule, MoneyPipe, ThDatePipe, AttachmentPanel],
  templateUrl: './subcontract.page.html',
  styleUrls: ['../../shared/doc.scss', './subcontract.page.scss'],
})
export class SubcontractPage implements OnInit {
  private readonly api = inject(SubcontractApi);
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(Notify);
  readonly canWrite = inject(AuthService).can(Perm.SUBCONTRACT_WRITE);
  readonly id = input.required<string>();
  readonly sc = signal<Sc | null>(null);
  readonly st = SC_STATUS;
  readonly cst = CLAIM_STATUS;
  readonly bst = BILL_STATUS;
  readonly title = computed(() => this.sc()?.title ?? '');

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.get(this.id()).subscribe({ next: (s) => this.sc.set(s), error: (e) => this.notify.error(e) });
  }

  private apply = {
    next: (s: Sc) => this.sc.set(s),
    error: (e: unknown) => this.notify.error(e),
  };

  edit(s: Sc): void {
    this.dialog
      .open(ScDialog, { data: { sc: s }, maxWidth: '96vw' })
      .afterClosed()
      .subscribe((r) => r && this.sc.set(r));
  }

  setStatus(status: string): void {
    const labels: Record<string, string> = { active: 'เริ่มงาน', completed: 'ปิดงาน', cancelled: 'ยกเลิกสัญญา' };
    confirmAction(this.dialog, { title: labels[status], message: `ยืนยัน${labels[status]} ${this.sc()!.docNo}?`, confirmText: labels[status], danger: status === 'cancelled' }).subscribe(
      (ok) => ok && this.api.status(this.id(), status).subscribe(this.apply),
    );
  }

  claim(s: Sc): void {
    this.dialog
      .open(ClaimDialog, { data: s })
      .afterClosed()
      .subscribe((r) => r && this.sc.set(r));
  }

  approve(claimId: string): void {
    confirmAction(this.dialog, { title: 'ตรวจรับงาน', message: 'ยืนยันตรวจรับงวดนี้ ระบบจะตั้งหนี้ให้ฝ่ายบัญชีและบันทึกเป็นต้นทุนโครงการ', confirmText: 'ตรวจรับ' }).subscribe((ok) => {
      if (!ok) return;
      this.api.approveClaim(this.id(), claimId).subscribe({
        next: (s) => {
          this.sc.set(s);
          this.notify.ok('ตรวจรับและตั้งหนี้แล้ว');
        },
        error: (e) => this.notify.error(e),
      });
    });
  }

  removeClaim(claimId: string): void {
    confirmAction(this.dialog, { title: 'ลบงวดเบิก', message: 'ลบงวดที่ยังไม่ตรวจรับนี้?', confirmText: 'ลบ', danger: true }).subscribe(
      (ok) => ok && this.api.deleteClaim(this.id(), claimId).subscribe(this.apply),
    );
  }

  release(s: Sc): void {
    const left = round2(s.retentionHeld - s.retentionReleased);
    prompt(this.dialog, { title: 'คืนเงินประกันผลงาน', message: `ค้างคืน ${left.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท ระบบจะตั้งหนี้ยอดที่คืน`, label: 'จำนวนเงิน', value: String(left), confirmText: 'คืนเงิน' }).subscribe((v) => {
      if (v === undefined) return;
      this.api.releaseRetention(this.id(), Number(v)).subscribe({
        next: (r) => {
          this.sc.set(r);
          this.notify.ok('ตั้งหนี้คืนเงินประกันแล้ว');
        },
        error: (e) => this.notify.error(e),
      });
    });
  }
}
