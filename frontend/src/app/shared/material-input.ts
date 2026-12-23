import { Component, inject, input, model, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { Subject, debounceTime, switchMap } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MaterialOption, PurchaseApi } from '../features/purchase/purchase.api';

/** ช่องรายการที่พิมพ์อิสระได้ และค้นหาวัสดุจากฐานราคากลางมาเติมให้ */
@Component({
  selector: 'app-material-input',
  imports: [FormsModule, MatAutocompleteModule],
  templateUrl: './material-input.html',
  styleUrl: './material-input.scss',
})
export class MaterialInput {
  private readonly api = inject(PurchaseApi);
  readonly description = model<string>('');
  readonly code = input<string | null>(null);
  readonly disabled = input(false);
  readonly label = input('รายการ');
  readonly placeholder = input('พิมพ์ชื่อหรือรหัสวัสดุ');
  readonly picked = output<MaterialOption>();
  /** พิมพ์แก้ข้อความเอง (ไม่ได้เลือกจากรายการ) */
  readonly typed = output<string>();
  readonly options = signal<MaterialOption[]>([]);
  private readonly search$ = new Subject<string>();
  text: string | MaterialOption = '';
  readonly display = (v: string | MaterialOption | null) => (typeof v === 'string' ? v : (v?.name ?? ''));

  constructor() {
    this.search$
      .pipe(
        debounceTime(250),
        switchMap((q) => this.api.materials(q)),
        takeUntilDestroyed(),
      )
      .subscribe((l) => this.options.set(l));
  }

  ngOnInit(): void {
    this.text = this.description();
  }

  onType(v: string | MaterialOption): void {
    if (typeof v !== 'string') return;
    this.description.set(v);
    this.typed.emit(v);
    if (v.trim().length >= 2) this.search$.next(v.trim());
  }

  pick(m: MaterialOption): void {
    this.text = m.name;
    this.description.set(m.name);
    this.picked.emit(m);
  }
}
