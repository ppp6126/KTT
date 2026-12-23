import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { thDateShort } from '../../core/util/format';
import { MoneyPipe, QtyPipe, bahtText } from '../../core/util/money';
import { Notify } from '../../shared/notify.service';
import { ContractsApi, Vo } from '../contracts/contracts.api';
import { CompanyHeaderStore } from './company-header';
import { PrintToolbar } from './print-toolbar';

/** ใบงานเพิ่ม-ลด (Variation Order) ให้ลูกค้าลงนามยืนยัน */
@Component({
  selector: 'app-vo-print-page',
  imports: [PrintToolbar, MoneyPipe, QtyPipe],
  providers: [CompanyHeaderStore],
  templateUrl: './vo-print.page.html',
  styleUrls: ['./print.scss', './quotation-print.page.scss', './vo-print.page.scss'],
})
export class VoPrintPage implements OnInit {
  private readonly api = inject(ContractsApi);
  private readonly notify = inject(Notify);
  readonly store = inject(CompanyHeaderStore);
  readonly id = input.required<string>();
  readonly v = signal<Vo | null>(null);
  readonly date = thDateShort;
  readonly words = bahtText;
  readonly Math = Math;
  readonly fillers = computed(() => Array.from({ length: Math.max(0, 10 - (this.v()?.items.length ?? 0)) }, (_, i) => i));

  ngOnInit(): void {
    this.store.load();
    this.api.vo(this.id()).subscribe({ next: (v) => this.v.set(v), error: (e) => this.notify.error(e) });
  }

  close(): void {
    window.close();
    history.back();
  }
}
