import { Component, OnInit, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { Perm } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ThDatePipe, todayIso } from '../../core/util/format';
import { MoneyPipe } from '../../core/util/money';
import { confirmAction } from '../../shared/confirm-dialog';
import { Notify } from '../../shared/notify.service';
import { prompt } from '../../shared/prompt-dialog';
import { PAY_METHOD } from './ap-list.page';
import { ApApi, COST_CATEGORY, PV_STATUS, Pv } from './ap.api';

@Component({
  selector: 'app-voucher-page',
  imports: [RouterLink, MatButtonModule, MatIconModule, MoneyPipe, ThDatePipe],
  templateUrl: './voucher.page.html',
  styleUrl: '../../shared/doc.scss',
})
export class VoucherPage implements OnInit {
  private readonly api = inject(ApApi);
  private readonly notify = inject(Notify);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  readonly canWrite = inject(AuthService).can(Perm.AP_WRITE);
  readonly id = input.required<string>();
  readonly pv = signal<Pv | null>(null);
  readonly st = PV_STATUS;
  readonly cat = COST_CATEGORY;
  readonly method = PAY_METHOD;

  ngOnInit(): void {
    this.api.voucher(this.id()).subscribe({
      next: (p) => this.pv.set(p),
      error: (e) => {
        this.notify.error(e);
        this.router.navigateByUrl('/ap');
      },
    });
  }

  private done = { next: (p: Pv) => this.pv.set(p), error: (e: unknown) => this.notify.error(e) };

  approve(): void {
    const p = this.pv()!;
    confirmAction(this.dialog, { title: 'อนุมัติจ่าย', message: `อนุมัติจ่าย ${p.supplierName} สุทธิ ${p.netPaid.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท?`, confirmText: 'อนุมัติ' }).subscribe(
      (ok) => ok && this.api.voucherAction(p.id, 'approve').subscribe(this.done),
    );
  }

  pay(): void {
    const p = this.pv()!;
    prompt(this.dialog, { title: 'บันทึกจ่ายแล้ว', message: `วันที่จ่ายจะใช้เป็นวันที่ในหนังสือรับรอง 50 ทวิ (${p.payDate})`, label: 'เลขที่อ้างอิงการโอน / เลขที่เช็ค', confirmText: 'บันทึกจ่าย' }).subscribe((v) => {
      if (v === undefined) return;
      this.api.voucherAction(p.id, 'pay', { paidDate: p.payDate > todayIso() ? todayIso() : p.payDate, bankRef: v || null }).subscribe({
        next: (r) => {
          this.pv.set(r);
          this.notify.ok(r.certificates.length ? 'บันทึกจ่ายและออกหนังสือรับรอง 50 ทวิ แล้ว' : 'บันทึกจ่ายแล้ว');
        },
        error: (e) => this.notify.error(e),
      });
    });
  }

  voidPv(): void {
    prompt(this.dialog, { title: 'ยกเลิกใบสำคัญจ่าย', message: 'หนังสือรับรอง 50 ทวิ ที่ออกไปแล้วจะถูกยกเลิกด้วย', label: 'เหตุผล', confirmText: 'ยกเลิกเอกสาร', required: true }).subscribe((v) => {
      if (!v) return;
      this.api.voucherAction(this.pv()!.id, 'void', { reason: v }).subscribe(this.done);
    });
  }
}
