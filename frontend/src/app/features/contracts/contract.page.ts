import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { ThDatePipe } from '../../core/util/format';
import { MoneyPipe } from '../../core/util/money';
import { confirmAction } from '../../shared/confirm-dialog';
import { Notify } from '../../shared/notify.service';
import { prompt } from '../../shared/prompt-dialog';
import { DOC_STATUS, DOC_TYPE, FinanceApi, SalesDocRow } from '../finance/finance.api';
import { MilestoneEditor, ContractEditDialog } from './contract-dialogs';
import { CONTRACT_STATUS, Contract, ContractsApi, MILESTONE_STATUS, Milestone, VO_STATUS } from './contracts.api';

/**
 * หน้าสัญญา: สรุปการเงิน งวดงาน (ส่งมอบ → วางบิล → รับเงิน) งานเพิ่ม-ลด และเอกสารการเงินของสัญญา
 * ใช้ได้ทั้งเป็นหน้าเต็ม (/contracts/:id) และฝังในแท็บของโครงการ (embedded)
 */
@Component({
  selector: 'app-contract-page',
  imports: [FormsModule, RouterLink, MatButtonModule, MatIconModule, MatMenuModule, MatSelectModule, MatCheckboxModule, MatTooltipModule, MoneyPipe, ThDatePipe, MilestoneEditor],
  templateUrl: './contract.page.html',
  styleUrl: './contract.page.scss',
})
export class ContractPage implements OnInit {
  private readonly api = inject(ContractsApi);
  private readonly finance = inject(FinanceApi);
  private readonly notify = inject(Notify);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  /** route param (หน้าเต็ม) */
  readonly id = input<string>();
  /** ฝังในโครงการ: ส่ง projectId แทน */
  readonly projectId = input<string>();
  readonly embedded = input(false);

  readonly c = signal<Contract | null>(null);
  readonly docs = signal<SalesDocRow[]>([]);
  readonly sel = signal(new Set<string>());
  readonly selected = computed(() => [...this.sel()]);
  readonly editingMs = signal(false);
  readonly billedPct = computed(() => {
    const c = this.c();
    return c && c.financials.revisedAmount ? Math.round((c.financials.billed / c.financials.revisedAmount) * 1000) / 10 : 0;
  });
  msDraft: Milestone[] = [];
  docType = 'invoice';
  readonly Math = Math;
  readonly st = CONTRACT_STATUS;
  readonly ms = MILESTONE_STATUS;
  readonly vo = VO_STATUS;
  readonly dt = DOC_TYPE;
  readonly ds = DOC_STATUS;
  canFinance = false;
  canFinanceRead = false;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.canFinance = this.auth.can('finance.write');
    this.canFinanceRead = this.auth.can('finance.read');
    const obs = this.id() ? this.api.get(this.id()!) : this.api.byProject(this.projectId()!);
    obs.subscribe({
      next: (c) => {
        this.c.set(c);
        this.sel.set(new Set());
        if (this.canFinanceRead) {
          this.finance.list({ contractId: c.id, page: 0, size: 100 }).subscribe((r) => this.docs.set(r.items));
        }
      },
      error: (e) => this.notify.error(e),
    });
  }

  toggle(id: string): void {
    this.sel.update((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  edit(): void {
    this.dialog
      .open(ContractEditDialog, { data: this.c() })
      .afterClosed()
      .subscribe((c) => {
        if (c) {
          this.c.set(c);
          this.notify.ok('บันทึกสัญญาแล้ว');
        }
      });
  }

  startEditMs(): void {
    this.msDraft = this.c()!.milestones.filter((m) => !m.changeOrderId).map((m) => ({ ...m }));
    this.editingMs.set(true);
  }

  saveMs(): void {
    const body = this.msDraft.map((m) => ({ id: m.id, name: m.name.trim(), criteria: m.criteria, pct: Number(m.pct) || 0, dueDate: m.dueDate || null }));
    this.api.saveMilestones(this.c()!.id, body).subscribe({
      next: (c) => {
        this.c.set(c);
        this.editingMs.set(false);
        this.notify.ok('บันทึกงวดงานแล้ว');
      },
      error: (e) => this.notify.error(e),
    });
  }

  ready(m: Milestone, ready: boolean): void {
    this.api.milestoneReady(this.c()!.id, m.id!, ready).subscribe({ next: (c) => this.c.set(c), error: (e) => this.notify.error(e) });
  }

  setStatus(status: string): void {
    const label = status === 'active' ? 'เปิดใช้สัญญา' : 'ปิดสัญญา';
    confirmAction(this.dialog, {
      title: label,
      message: status === 'active' ? 'เมื่อเปิดใช้แล้วจะแก้มูลค่าและเงื่อนไขการเงินไม่ได้ (ทำเป็น VO แทน)' : 'ยืนยันว่างานตามสัญญาเสร็จสมบูรณ์',
      confirmText: label,
    }).subscribe((ok) => {
      if (!ok) return;
      this.api.status(this.c()!.id, status).subscribe({ next: (c) => this.c.set(c), error: (e) => this.notify.error(e) });
    });
  }

  terminate(): void {
    prompt(this.dialog, { title: 'ยกเลิกสัญญา', label: 'เหตุผล', confirmText: 'ยกเลิกสัญญา', required: true, multiline: true }).subscribe((r) => {
      if (!r) return;
      this.api.status(this.c()!.id, 'terminated', r).subscribe({ next: (c) => this.c.set(c), error: (e) => this.notify.error(e) });
    });
  }

  remove(): void {
    confirmAction(this.dialog, { title: 'ลบสัญญา', message: `ลบสัญญาฉบับร่าง ${this.c()!.docNo}`, confirmText: 'ลบ', danger: true }).subscribe((ok) => {
      if (!ok) return;
      const pid = this.c()!.projectId;
      this.api.delete(this.c()!.id).subscribe({
        next: () => {
          this.notify.ok('ลบสัญญาแล้ว');
          if (this.embedded()) this.c.set(null);
          else this.router.navigate(['/projects', pid]);
        },
        error: (e) => this.notify.error(e),
      });
    });
  }

  releaseRetention(): void {
    const held = this.c()!.financials.retentionHeld;
    prompt(this.dialog, {
      title: 'รับคืนเงินประกันผลงาน',
      message: `ลูกค้ากันไว้ ${held.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท ระบบจะออกใบเสร็จรับเงิน (/ใบกำกับภาษีสำหรับ VAT ของเงินประกัน) ลงวันที่วันนี้ให้อัตโนมัติ`,
      label: 'จำนวนเงินที่ได้รับคืน (บาท)',
      value: String(held),
      confirmText: 'บันทึก',
      required: true,
    }).subscribe((v) => {
      if (!v) return;
      this.api.releaseRetention(this.c()!.id, Number(v.replace(/,/g, ''))).subscribe({
        next: (c) => {
          this.c.set(c);
          this.notify.ok('บันทึกรับคืนและออกใบเสร็จแล้ว');
        },
        error: (e) => this.notify.error(e),
      });
    });
  }

  invoice(advance: boolean): void {
    this.finance
      .fromContract({ contractId: this.c()!.id, docType: this.docType, advance, milestoneIds: advance ? [] : this.selected() })
      .subscribe({
        next: (d) => this.router.navigate(['/finance/docs', d.id]),
        error: (e) => this.notify.error(e),
      });
  }
}
