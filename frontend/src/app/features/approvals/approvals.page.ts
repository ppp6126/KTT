import { Component, OnInit, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { ThDatePipe } from '../../core/util/format';
import { MoneyPipe } from '../../core/util/money';
import { Notify } from '../../shared/notify.service';
import { prompt } from '../../shared/prompt-dialog';
import { Perm } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ContractsApi, VoRow } from '../contracts/contracts.api';
import { PendingApproval, QuotationsApi } from '../quotations/quotations.api';

/** US-15 ผู้บริหารอนุมัติใบเสนอราคาที่ส่วนลดเกินเกณฑ์ */
@Component({
  selector: 'app-approvals-page',
  imports: [RouterLink, MatButtonModule, MatIconModule, ThDatePipe, MoneyPipe],
  templateUrl: './approvals.page.html',
  styleUrl: './approvals.page.scss',
})
export class ApprovalsPage implements OnInit {
  private readonly api = inject(QuotationsApi);
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(Notify);
  private readonly contracts = inject(ContractsApi);
  private readonly auth = inject(AuthService);
  readonly items = signal<PendingApproval[]>([]);
  readonly vos = signal<VoRow[]>([]);

  ngOnInit(): void {
    this.load();
    if (this.auth.can(Perm.CONTRACT_APPROVE)) {
      this.contracts.pendingVo().subscribe({ next: (r) => this.vos.set(r), error: (e) => this.notify.error(e) });
    }
  }

  load(): void {
    if (!this.auth.can(Perm.QUOTATION_APPROVE)) return;
    this.api.pending().subscribe({ next: (r) => this.items.set(r), error: (e) => this.notify.error(e) });
  }

  decide(a: PendingApproval, approve: boolean): void {
    prompt(this.dialog, {
      title: approve ? `อนุมัติ ${a.displayNo}` : `ไม่อนุมัติ ${a.displayNo}`,
      label: approve ? 'ความเห็น (ถ้ามี)' : 'เหตุผล',
      confirmText: approve ? 'อนุมัติ' : 'ไม่อนุมัติ',
      required: !approve,
      multiline: true,
    }).subscribe((comment) => {
      if (comment === undefined) return;
      this.api.decide(a.approvalId, approve, comment || null).subscribe({
        next: () => {
          this.notify.ok(approve ? 'อนุมัติแล้ว' : 'ส่งกลับให้แก้ไขแล้ว');
          this.load();
        },
        error: (e) => this.notify.error(e),
      });
    });
  }
}
