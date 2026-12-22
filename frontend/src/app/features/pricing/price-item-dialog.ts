import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { errorMessage } from '../../core/api/api-error';
import { Category, MaterialRow, PriceType, PricingApi, RateRow, TRADES } from './pricing.api';

export interface PriceItemDialogData {
  type: PriceType;
  item: MaterialRow | RateRow | null;
  categories: Category[];
}

const TITLES: Record<PriceType, string> = { materials: 'วัสดุ', labor: 'ค่าแรง', equipment: 'เครื่องจักร/อุปกรณ์' };

@Component({
  selector: 'app-price-item-dialog',
  imports: [ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule],
  templateUrl: './price-item-dialog.html',
  styleUrl: './price-item-dialog.scss',
})
export class PriceItemDialog {
  readonly data = inject<PriceItemDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<PriceItemDialog, boolean>);
  private readonly api = inject(PricingApi);
  readonly title = TITLES[this.data.type];
  readonly trades = Object.entries(TRADES);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  private readonly m = this.data.item as MaterialRow | null;
  private readonly r = this.data.item as RateRow | null;

  readonly form = inject(FormBuilder).nonNullable.group({
    code: [this.data.item?.code ?? '', Validators.required],
    name: [this.data.item?.name ?? '', Validators.required],
    unit: [this.data.item?.unit ?? '', Validators.required],
    categoryId: [this.m?.categoryId ?? ''],
    costPrice: [this.m?.costPrice ?? 0, [Validators.required, Validators.min(0)]],
    sellPrice: [this.m?.sellPrice ?? 0, [Validators.required, Validators.min(0)]],
    supplierName: [this.m?.supplierName ?? ''],
    trade: [this.r?.trade ?? 'mason'],
    rate: [this.r?.rate ?? 0, [Validators.required, Validators.min(0)]],
  });

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const body =
      this.data.type === 'materials'
        ? {
            code: v.code.trim(),
            name: v.name.trim(),
            unit: v.unit.trim(),
            categoryId: v.categoryId || null,
            costPrice: Number(v.costPrice),
            sellPrice: Number(v.sellPrice),
            supplierName: v.supplierName || null,
          }
        : this.data.type === 'labor'
          ? { code: v.code.trim(), name: v.name.trim(), unit: v.unit.trim(), trade: v.trade, rate: Number(v.rate) }
          : { code: v.code.trim(), name: v.name.trim(), unit: v.unit.trim(), rate: Number(v.rate) };
    this.busy.set(true);
    this.api.save(this.data.type, this.data.item?.id ?? null, body).subscribe({
      next: () => this.ref.close(true),
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }
}
