import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { errorMessage } from '../../core/api/api-error';
import { todayIso } from '../../core/util/format';
import { MoneyPipe, round2 } from '../../core/util/money';
import { Contract, ContractUpdate, ContractsApi, FromQuotation, Milestone } from './contracts.api';

const STYLES = `
  .content { width: min(720px, 90vw); }
  .full { display: block; width: 100%; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); column-gap: 12px; }
  @media (max-width: 640px) { .grid { grid-template-columns: 1fr 1fr; } }
  .err { color: var(--ktt-danger); margin: 0 0 12px; }
  h3 { margin: 12px 0 6px; }
  .ms { width: 100%; border-collapse: collapse; margin-bottom: 6px; }
  .ms th { text-align: left; color: var(--ktt-steel); font-weight: 500; padding: 4px; font-size: 0.85rem; }
  .ms td { padding: 2px 4px; vertical-align: middle; }
  .ms input { width: 100%; height: 32px; padding: 0 6px; border: 1px solid var(--ktt-line); border-radius: 4px; font: inherit; box-sizing: border-box; }
  .ms input[type='number'] { text-align: right; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .sum { display: flex; justify-content: space-between; font-size: 0.9rem; }
  .bad { color: var(--ktt-danger); font-weight: 600; }
`;

/** ตัวแก้งวดงานที่ใช้ทั้งตอนแปลงใบเสนอราคาและในหน้าสัญญา */
@Component({
  selector: 'app-milestone-editor',
  imports: [FormsModule, MatButtonModule, MatIconModule, MoneyPipe],
  templateUrl: './milestone-editor.html',
  styles: STYLES,
})
export class MilestoneEditor {
  /** แก้ไขใน array นี้โดยตรง (ผู้เรียกเป็นเจ้าของ array) */
  readonly list = input.required<Milestone[]>();
  readonly amount = input(0);
  readonly Math = Math;

  get items(): Milestone[] {
    return this.list();
  }

  totalPct(): number {
    return Math.round(this.items.reduce((s, m) => s + (Number(m.pct) || 0), 0) * 1000) / 1000;
  }

  amountOf(pct: number): number {
    return round2(((Number(pct) || 0) * this.amount()) / 100);
  }
}

// ======================================================================= แปลงใบเสนอราคาเป็นสัญญา

export interface FromQuotationData {
  quotationId: string;
  displayNo: string;
  title: string | null;
  baseAmount: number;
  durationDays: number | null;
}

@Component({
  selector: 'app-from-quotation-dialog',
  imports: [FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MatIconModule, MoneyPipe, MilestoneEditor],
  templateUrl: './from-quotation-dialog.html',
  styles: STYLES,
})
export class FromQuotationDialog {
  private readonly api = inject(ContractsApi);
  private readonly ref = inject(MatDialogRef<FromQuotationDialog, Contract>);
  readonly data = inject<FromQuotationData>(MAT_DIALOG_DATA);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly m = {
    projectName: this.data.title ?? '',
    siteAddress: '',
    contractDate: todayIso(),
    startDate: todayIso(),
    endDate: '',
    advancePct: 0,
    retentionPct: 5,
    whtPct: 3,
  };

  /** ค่าตั้งต้น 3 งวด 30/40/30 ซึ่งใช้บ่อยในงานบ้าน แก้ได้ก่อนบันทึก */
  readonly milestones: Milestone[] = [
    { id: null, name: 'งวดที่ 1 เมื่อทำสัญญา / เริ่มงาน', criteria: null, pct: 30, dueDate: null },
    { id: null, name: 'งวดที่ 2 งานโครงสร้างแล้วเสร็จ', criteria: null, pct: 40, dueDate: null },
    { id: null, name: 'งวดที่ 3 ส่งมอบงานทั้งหมด', criteria: null, pct: 30, dueDate: null },
  ];

  save(ed: MilestoneEditor): void {
    const body: FromQuotation = {
      quotationId: this.data.quotationId,
      projectName: this.m.projectName || null,
      siteAddress: this.m.siteAddress || null,
      contractDate: this.m.contractDate || null,
      startDate: this.m.startDate || null,
      endDate: this.m.endDate || null,
      advancePct: Number(this.m.advancePct) || 0,
      retentionPct: Number(this.m.retentionPct) || 0,
      whtPct: this.m.whtPct,
      milestones: ed.items.map((x) => ({ ...x, pct: Number(x.pct) || 0, dueDate: x.dueDate || null })),
    };
    if (body.milestones.length && Math.abs(ed.totalPct() - 100) > 0.01) {
      this.error.set('งวดงานต้องรวมกันได้ 100%');
      return;
    }
    this.busy.set(true);
    this.api.fromQuotation(body).subscribe({
      next: (c) => this.ref.close(c),
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }
}

// ======================================================================= แก้ไขข้อมูลสัญญา

@Component({
  selector: 'app-contract-edit-dialog',
  imports: [FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MatCheckboxModule],
  templateUrl: './contract-edit-dialog.html',
  styles: STYLES + `.chk { display: flex; align-items: center; height: 56px; }`,
})
export class ContractEditDialog {
  private readonly api = inject(ContractsApi);
  private readonly ref = inject(MatDialogRef<ContractEditDialog, Contract>);
  readonly c = inject<Contract>(MAT_DIALOG_DATA);
  readonly draft = this.c.status === 'draft';
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly m = {
    title: this.c.title,
    customerName: this.c.customerName,
    customerAddress: this.c.customerAddress ?? '',
    customerTaxId: this.c.customerTaxId ?? '',
    contractDate: this.c.contractDate,
    startDate: this.c.startDate ?? '',
    endDate: this.c.endDate ?? '',
    amount: this.c.amount,
    vatEnabled: this.c.vatEnabled,
    vatPct: this.c.vatPct,
    advancePct: this.c.advancePct,
    retentionPct: this.c.retentionPct,
    whtPct: Number(this.c.whtPct),
    penaltyPerDay: this.c.penaltyPerDay,
    warrantyMonths: this.c.warrantyMonths,
    terms: this.c.terms ?? '',
    notes: this.c.notes ?? '',
    signedAt: this.c.signedAt ?? '',
  };

  save(): void {
    const m = this.m;
    const body: ContractUpdate = {
      title: m.title.trim(),
      customerName: m.customerName.trim(),
      customerAddress: m.customerAddress || null,
      customerTaxId: m.customerTaxId || null,
      customerBranchNo: this.c.customerBranchNo,
      contractDate: m.contractDate,
      startDate: m.startDate || null,
      endDate: m.endDate || null,
      amount: Number(m.amount) || 0,
      vatEnabled: m.vatEnabled,
      vatPct: Number(m.vatPct) || 0,
      advancePct: Number(m.advancePct) || 0,
      retentionPct: Number(m.retentionPct) || 0,
      whtPct: m.whtPct,
      penaltyPerDay: m.penaltyPerDay === null || (m.penaltyPerDay as unknown) === '' ? null : Number(m.penaltyPerDay),
      warrantyMonths: m.warrantyMonths === null || (m.warrantyMonths as unknown) === '' ? null : Number(m.warrantyMonths),
      terms: m.terms || null,
      notes: m.notes || null,
      signedAt: m.signedAt || null,
    };
    this.busy.set(true);
    this.api.update(this.c.id, body).subscribe({
      next: (c) => this.ref.close(c),
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }
}
