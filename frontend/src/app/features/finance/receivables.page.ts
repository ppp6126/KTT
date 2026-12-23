import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ThDatePipe } from '../../core/util/format';
import { MoneyPipe } from '../../core/util/money';
import { Notify } from '../../shared/notify.service';
import { FinanceApi, Receivables } from './finance.api';

/** ลูกหนี้คงค้างแยกตามอายุหนี้ (นับจากวันครบกำหนด) และเงินประกันผลงานที่ลูกค้ากันไว้ */
@Component({
  selector: 'app-receivables-page',
  imports: [RouterLink, MoneyPipe, ThDatePipe],
  templateUrl: './receivables.page.html',
  styleUrl: './receivables.page.scss',
})
export class ReceivablesPage implements OnInit {
  private readonly api = inject(FinanceApi);
  private readonly notify = inject(Notify);
  readonly data = signal<Receivables | null>(null);

  ngOnInit(): void {
    this.api.receivables().subscribe({ next: (r) => this.data.set(r), error: (e) => this.notify.error(e) });
  }

  z(v: number): string {
    return v ? v.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '–';
  }
}
