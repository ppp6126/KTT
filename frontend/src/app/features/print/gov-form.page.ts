import { Component, OnInit, inject, input, signal } from '@angular/core';
import { MoneyPipe, QtyPipe, bahtText } from '../../core/util/money';
import { Notify } from '../../shared/notify.service';
import { BoqApi, GovForm } from '../boq/boq.api';
import { PrintToolbar } from './print-toolbar';

/** แบบ ปร.4 (รายละเอียดค่าวัสดุและค่าแรง) และ ปร.5 (สรุปค่าก่อสร้างคูณ Factor F) */
@Component({
  selector: 'app-gov-form-page',
  imports: [PrintToolbar, MoneyPipe, QtyPipe],
  templateUrl: './gov-form.page.html',
  styleUrls: ['./print.scss', './gov-form.page.scss'],
})
export class GovFormPage implements OnInit {
  private readonly api = inject(BoqApi);
  private readonly notify = inject(Notify);
  readonly id = input.required<string>();
  readonly form = signal<GovForm | null>(null);
  readonly words = bahtText;

  ngOnInit(): void {
    this.api.govForm(this.id()).subscribe({ next: (f) => this.form.set(f), error: (e) => this.notify.error(e) });
  }

  close(): void {
    window.close();
    history.back();
  }
}
