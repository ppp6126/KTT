import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Subject, debounceTime, switchMap } from 'rxjs';
import { MoneyPipe } from '../../core/util/money';
import { BoqApi, PickItem } from './boq.api';

/** เลือกวัสดุ / ค่าแรง / เครื่องจักร จากฐานราคากลางมาใส่แถว BOQ */
@Component({
  selector: 'app-price-picker-dialog',
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatButtonToggleModule, MatFormFieldModule, MatInputModule, MatIconModule, MoneyPipe],
  templateUrl: './price-picker-dialog.html',
  styleUrl: './price-picker-dialog.scss',
})
export class PricePickerDialog implements OnInit {
  readonly ref = inject(MatDialogRef<PricePickerDialog, PickItem>);
  readonly data = inject<{ type?: string; q?: string }>(MAT_DIALOG_DATA);
  private readonly api = inject(BoqApi);
  readonly items = signal<PickItem[]>([]);
  readonly search$ = new Subject<void>();
  type = this.data?.type ?? 'material';
  q = this.data?.q ?? '';

  ngOnInit(): void {
    this.search$
      .pipe(
        debounceTime(200),
        switchMap(() => this.api.pick(this.q.trim(), this.type)),
      )
      .subscribe((r) => this.items.set(r));
    this.search$.next();
  }
}
