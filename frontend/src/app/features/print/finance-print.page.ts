import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { thDateShort } from '../../core/util/format';
import { MoneyPipe, QtyPipe, bahtText } from '../../core/util/money';
import { Notify } from '../../shared/notify.service';
import { FinanceApi, PAY_METHOD, SalesDoc } from '../finance/finance.api';
import { CompanyHeaderStore } from './company-header';
import { PrintToolbar } from './print-toolbar';

const EN: Record<string, string> = {
  invoice: 'Invoice',
  invoice_tax: 'Invoice / Tax Invoice',
  billing_note: 'Billing Note',
  receipt: 'Receipt',
  tax_receipt: 'Receipt / Tax Invoice',
  credit_note: 'Credit Note',
};

/**
 * เอกสารการเงินทุกชนิดในแบบฟอร์มเดียวกับใบเสนอราคาของบริษัท
 * ใบกำกับภาษีมีรายการครบตามมาตรา 86/4: คำว่า "ใบกำกับภาษี", ชื่อ ที่อยู่ เลขผู้เสียภาษีของผู้ขายและผู้ซื้อ
 * (พร้อมสำนักงานใหญ่/สาขา), เลขที่, วันที่, รายการ, มูลค่า และภาษีแยกจากมูลค่า
 */
@Component({
  selector: 'app-finance-print-page',
  imports: [PrintToolbar, MoneyPipe, QtyPipe],
  providers: [CompanyHeaderStore],
  templateUrl: './finance-print.page.html',
  styleUrls: ['./print.scss', './quotation-print.page.scss', './finance-print.page.scss'],
})
export class FinancePrintPage implements OnInit {
  private readonly api = inject(FinanceApi);
  private readonly notify = inject(Notify);
  readonly store = inject(CompanyHeaderStore);
  readonly id = input.required<string>();
  readonly d = signal<SalesDoc | null>(null);
  readonly copy = signal(false);
  readonly en = EN;
  readonly pm = PAY_METHOD;
  readonly date = thDateShort;
  readonly words = bahtText;
  readonly isReceipt = computed(() => ['receipt', 'tax_receipt'].includes(this.d()?.docType ?? ''));
  /** ใบเสร็จธรรมดา (อ้างใบกำกับภาษีเดิม) ไม่แสดง VAT ซ้ำ */
  readonly showVat = computed(() => this.d()?.docType !== 'receipt' && (this.d()?.vatAmount ?? 0) !== 0);
  readonly fillers = computed(() => {
    const d = this.d();
    const n = d?.docType === 'billing_note' ? d.billingLines.length : (d?.items.length ?? 0);
    return Array.from({ length: Math.max(0, 12 - n) }, (_, i) => i);
  });

  ngOnInit(): void {
    this.store.load();
    this.api.get(this.id()).subscribe({ next: (d) => this.d.set(d), error: (e) => this.notify.error(e) });
  }

  onPrint(): void {
    this.api.printed(this.id()).subscribe({ error: () => undefined });
  }

  close(): void {
    window.close();
    history.back();
  }
}
