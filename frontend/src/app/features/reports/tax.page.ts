import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TaxIdPipe, ThDatePipe, todayIso } from '../../core/util/format';
import { MoneyPipe } from '../../core/util/money';
import { CompanyHeaderStore } from '../print/company-header';
import { saveBlob } from '../../shared/files';
import { Notify } from '../../shared/notify.service';
import { ApApi, VatReport, WhtReport } from '../ap/ap.api';

type Kind = 'sales' | 'purchase' | 'pnd3' | 'pnd53';

const TH_MONTH_FULL = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

export function periodLabel(p: string): string {
  const [y, m] = p.split('-').map(Number);
  return `${TH_MONTH_FULL[m - 1]} ${y + 543}`;
}

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

/** รายงานภาษีซื้อ ภาษีขาย และ ภ.ง.ด.3/53 รายเดือน สำหรับยื่นเอง (ไม่เชื่อมโปรแกรมบัญชี) */
@Component({
  selector: 'app-tax-page',
  imports: [FormsModule, RouterLink, MatButtonModule, MatButtonToggleModule, MatIconModule, MoneyPipe, ThDatePipe, TaxIdPipe],
  templateUrl: './tax.page.html',
  providers: [CompanyHeaderStore],
  styleUrls: ['../../shared/doc.scss', './tax.page.scss'],
})
export class TaxPage implements OnInit {
  private readonly api = inject(ApApi);
  private readonly notify = inject(Notify);
  private readonly store = inject(CompanyHeaderStore);
  readonly company = computed(() => this.store.header()?.company ?? null);
  readonly thisMonth = todayIso().slice(0, 7);
  readonly kind = signal<Kind>('sales');
  readonly period = signal(this.thisMonth);
  readonly vat = signal<VatReport | null>(null);
  readonly wht = signal<WhtReport | null>(null);
  readonly periodText = computed(() => periodLabel(this.period()));
  readonly title = computed(
    () => ({ sales: 'รายงานภาษีขาย', purchase: 'รายงานภาษีซื้อ', pnd3: 'ใบแนบ ภ.ง.ด.3 (บุคคลธรรมดา)', pnd53: 'ใบแนบ ภ.ง.ด.53 (นิติบุคคล)' })[this.kind()],
  );

  ngOnInit(): void {
    this.store.load();
    this.load();
  }

  shift(n: number): void {
    const [y, m] = this.period().split('-').map(Number);
    const d = new Date(y, m - 1 + n, 1);
    this.period.set(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    this.load();
  }

  load(): void {
    const k = this.kind();
    const p = this.period();
    if (!p) return;
    if (k === 'sales' || k === 'purchase') {
      this.wht.set(null);
      this.api.vat(k, p).subscribe({ next: (r) => this.vat.set(r), error: (e) => this.notify.error(e) });
    } else {
      this.vat.set(null);
      this.api.wht(k, p).subscribe({ next: (r) => this.wht.set(r), error: (e) => this.notify.error(e) });
    }
  }

  print(): void {
    window.print();
  }

  csv(): void {
    const lines: unknown[][] = [];
    const v = this.vat();
    const w = this.wht();
    if (v) {
      lines.push(['ลำดับ', 'วันที่', 'เลขที่ใบกำกับภาษี', 'ชื่อ', 'เลขผู้เสียภาษี', 'สาขา', 'มูลค่า', 'ภาษีมูลค่าเพิ่ม', 'หมายเหตุ']);
      v.rows.forEach((r, i) => lines.push([i + 1, r.date, r.docNo, r.partyName, r.partyTaxId, r.partyBranch ?? '00000', r.base.toFixed(2), r.vat.toFixed(2), r.note]));
      lines.push(['', '', '', 'รวม', '', '', v.totalBase.toFixed(2), v.totalVat.toFixed(2), '']);
    } else if (w) {
      lines.push(['ลำดับ', 'เลขผู้เสียภาษี', 'ชื่อ', 'ที่อยู่', 'วันที่จ่าย', 'ประเภทเงินได้', 'อัตรา', 'จำนวนเงิน', 'ภาษีที่หัก', 'เลขที่ 50 ทวิ']);
      w.rows.forEach((r, i) => lines.push([i + 1, r.payeeTaxId, r.payeeName, r.payeeAddress, r.payDate, r.incomeType, r.rate, r.amount.toFixed(2), r.wht.toFixed(2), r.certNo]));
      lines.push(['', '', 'รวม', '', '', '', '', w.totalAmount.toFixed(2), w.totalWht.toFixed(2), '']);
    } else {
      return;
    }
    const text = '﻿' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n');
    saveBlob(new Blob([text], { type: 'text/csv;charset=utf-8' }), `${this.kind()}-${this.period()}.csv`);
  }
}
