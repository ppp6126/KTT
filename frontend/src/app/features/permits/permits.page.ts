import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { errorMessage } from '../../core/api/api-error';
import { Perm } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ThDatePipe, addDaysIso, todayIso } from '../../core/util/format';
import { AttachmentPanel } from '../../shared/attachment-panel';
import { confirmAction } from '../../shared/confirm-dialog';
import { Lookups } from '../../shared/lookups';
import { Notify } from '../../shared/notify.service';
import { Options } from '../../shared/options';
import { PERMIT_KIND, PERMIT_STATE, Permit, PermitSave, PermitsApi } from './permits.api';

// ======================================================================= ฟอร์ม

@Component({
  selector: 'app-permit-dialog',
  imports: [FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, AttachmentPanel],
  templateUrl: './permit-dialog.html',
  styleUrl: './permit-dialog.scss',
})
export class PermitDialog {
  private readonly api = inject(PermitsApi);
  private readonly ref = inject(MatDialogRef<PermitDialog, Permit>);
  readonly projects = toSignal(inject(Options).projects(), { initialValue: [] });
  readonly users = toSignal(inject(Lookups).users(), { initialValue: [] });
  readonly p = inject<Permit | null>(MAT_DIALOG_DATA);
  readonly kinds = Object.entries(PERMIT_KIND);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  m: PermitSave = {
    kind: this.p?.kind ?? 'building_permit',
    name: this.p?.name ?? '',
    number: this.p?.number ?? null,
    issuer: this.p?.issuer ?? null,
    projectId: this.p?.projectId ?? null,
    issueDate: this.p?.issueDate ?? null,
    expiryDate: this.p?.expiryDate ?? null,
    notifyDays: this.p?.notifyDays ?? 30,
    ownerId: this.p?.ownerId ?? null,
    notes: this.p?.notes ?? null,
  };

  save(): void {
    this.busy.set(true);
    this.error.set(null);
    this.api
      .save(this.p?.id ?? null, { ...this.m, issueDate: this.m.issueDate || null, expiryDate: this.m.expiryDate || null, notifyDays: Number(this.m.notifyDays) || 0 })
      .subscribe({
        next: (r) => this.ref.close(r),
        error: (e) => {
          this.busy.set(false);
          this.error.set(errorMessage(e));
        },
      });
  }
}

@Component({
  selector: 'app-renew-dialog',
  imports: [FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatButtonModule, ThDatePipe],
  templateUrl: './renew-dialog.html',
  styleUrl: './renew-dialog.scss',
})
export class RenewDialog {
  private readonly api = inject(PermitsApi);
  private readonly ref = inject(MatDialogRef<RenewDialog, Permit>);
  readonly p = inject<Permit>(MAT_DIALOG_DATA);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  number = '';
  issueDate = todayIso();
  expiryDate = this.p.expiryDate ? addDaysIso(this.p.expiryDate, 365) : '';
  notes = '';

  save(): void {
    this.busy.set(true);
    this.api.renew(this.p.id, { number: this.number || null, issueDate: this.issueDate || null, expiryDate: this.expiryDate, notes: this.notes || null }).subscribe({
      next: (r) => this.ref.close(r),
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }
}

// ======================================================================= หน้า

@Component({
  selector: 'app-permits-page',
  imports: [FormsModule, MatButtonModule, MatButtonToggleModule, MatIconModule, MatMenuModule, MatFormFieldModule, MatInputModule, MatSelectModule, ThDatePipe],
  templateUrl: './permits.page.html',
  styleUrls: ['../../shared/doc.scss', './permits.page.scss'],
})
export class PermitsPage implements OnInit {
  private readonly api = inject(PermitsApi);
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(Notify);
  readonly canWrite = inject(AuthService).can(Perm.PERMIT_WRITE);
  readonly kinds = Object.entries(PERMIT_KIND);
  readonly kindLabel = PERMIT_KIND;
  readonly st = PERMIT_STATE;
  readonly filter = signal('all');
  readonly rows = signal<Permit[]>([]);
  private readonly active = signal<Permit[]>([]);
  readonly counts = computed(() => {
    const a = this.active();
    return { all: a.length, soon: a.filter((p) => p.state === 'soon').length, expired: a.filter((p) => p.state === 'expired').length };
  });
  kind = '';
  q = '';

  ngOnInit(): void {
    this.load();
  }

  setFilter(f: string): void {
    this.filter.set(f);
    this.load();
  }

  load(): void {
    this.api.list({ filter: this.filter(), kind: this.kind || undefined, q: this.q.trim() || undefined }).subscribe({
      next: (r) => this.rows.set(r),
      error: (e) => this.notify.error(e),
    });
    this.api.list({}).subscribe((r) => this.active.set(r));
  }

  edit(p: Permit | null): void {
    this.dialog
      .open(PermitDialog, { data: p, maxWidth: '96vw' })
      .afterClosed()
      .subscribe((r) => r && this.load());
  }

  renew(p: Permit): void {
    this.dialog
      .open(RenewDialog, { data: p })
      .afterClosed()
      .subscribe((r) => {
        if (!r) return;
        this.notify.ok('ต่ออายุแล้ว แนบสำเนาฉบับใหม่ได้ที่เมนูแก้ไข');
        this.load();
      });
  }

  setStatus(p: Permit, status: 'active' | 'renewing' | 'cancelled'): void {
    const go = () => this.api.status(p.id, status).subscribe({ next: () => this.load(), error: (e) => this.notify.error(e) });
    if (status !== 'cancelled') {
      go();
      return;
    }
    confirmAction(this.dialog, { title: 'เลิกใช้เอกสาร', message: `${p.name} จะไม่แจ้งเตือนอีก และย้ายไปอยู่ในประวัติ`, confirmText: 'เลิกใช้', danger: true }).subscribe((ok) => ok && go());
  }

  remove(p: Permit): void {
    confirmAction(this.dialog, { title: 'ลบเอกสาร', message: `ลบ ${p.name}? ใช้กรณีบันทึกผิดเท่านั้น`, confirmText: 'ลบ', danger: true }).subscribe(
      (ok) => ok && this.api.remove(p.id).subscribe({ next: () => this.load(), error: (e) => this.notify.error(e) }),
    );
  }
}
