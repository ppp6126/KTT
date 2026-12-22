import { Component, OnInit, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { ThDatePipe } from '../../core/util/format';
import { MoneyPipe } from '../../core/util/money';
import { PriceHistory, PricingApi } from './pricing.api';

const FIELD: Record<string, string> = { cost_price: 'ต้นทุน', sell_price: 'ราคาขาย', rate: 'ราคา' };

@Component({
  selector: 'app-price-history-dialog',
  imports: [MatDialogModule, MatButtonModule, MoneyPipe, ThDatePipe],
  templateUrl: './price-history-dialog.html',
  styleUrl: './price-history-dialog.scss',
})
export class PriceHistoryDialog implements OnInit {
  readonly data = inject<{ itemType: 'material' | 'labor' | 'equipment'; id: string; title: string }>(MAT_DIALOG_DATA);
  private readonly api = inject(PricingApi);
  readonly rows = signal<PriceHistory[]>([]);
  readonly field = FIELD;

  ngOnInit(): void {
    this.api.history(this.data.itemType, this.data.id).subscribe((r) => this.rows.set(r));
  }
}
