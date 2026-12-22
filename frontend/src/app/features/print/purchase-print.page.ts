import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { TaxIdPipe, thDateShort } from '../../core/util/format';
import { MoneyPipe, QtyPipe, bahtText } from '../../core/util/money';
import { Notify } from '../../shared/notify.service';
import { PAY_METHOD } from '../ap/ap-list.page';
import { ApApi, COST_CATEGORY, Pv } from '../ap/ap.api';
import { Po, PurchaseApi } from '../purchase/purchase.api';
import { CompanyHeaderStore } from './company-header';
import { PrintToolbar } from './print-toolbar';

function closeWindow(): void {
  window.close();
  history.back();
}

/** ใบสั่งซื้อ (Purchase Order) ส่งให้ผู้ขาย */
@Component({
  selector: 'app-po-print-page',
  imports: [PrintToolbar, MoneyPipe, QtyPipe, TaxIdPipe],
  providers: [CompanyHeaderStore],
  templateUrl: './po-print-page.html',
  styleUrls: ['./print.scss', './quotation-print.page.scss', './po-print-page.scss'],
})
export class PoPrintPage implements OnInit {
  private readonly api = inject(PurchaseApi);
  private readonly notify = inject(Notify);
  readonly store = inject(CompanyHeaderStore);
  readonly id = input.required<string>();
  readonly p = signal<Po | null>(null);
  readonly date = thDateShort;
  readonly words = bahtText;
  readonly close = closeWindow;
  readonly fillers = computed(() => Array.from({ length: Math.max(0, 12 - (this.p()?.items.length ?? 0)) }, (_, i) => i));

  ngOnInit(): void {
    this.store.load();
    this.api.po(this.id()).subscribe({ next: (p) => this.p.set(p), error: (e) => this.notify.error(e) });
  }
}

/** ใบสำคัญจ่าย (Payment Voucher) เก็บเข้าแฟ้มคู่ใบกำกับภาษีผู้ขาย */
@Component({
  selector: 'app-pv-print-page',
  imports: [PrintToolbar, MoneyPipe, TaxIdPipe],
  providers: [CompanyHeaderStore],
  templateUrl: './pv-print-page.html',
  styleUrls: ['./print.scss', './quotation-print.page.scss', './pv-print-page.scss'],
})
export class PvPrintPage implements OnInit {
  private readonly api = inject(ApApi);
  private readonly notify = inject(Notify);
  readonly store = inject(CompanyHeaderStore);
  readonly id = input.required<string>();
  readonly v = signal<Pv | null>(null);
  readonly date = thDateShort;
  readonly words = bahtText;
  readonly close = closeWindow;
  readonly method = PAY_METHOD;
  readonly cat = COST_CATEGORY;
  readonly fillers = computed(() => Array.from({ length: Math.max(0, 8 - (this.v()?.lines.length ?? 0)) }, (_, i) => i));

  ngOnInit(): void {
    this.store.load();
    this.api.voucher(this.id()).subscribe({ next: (v) => this.v.set(v), error: (e) => this.notify.error(e) });
  }
}
