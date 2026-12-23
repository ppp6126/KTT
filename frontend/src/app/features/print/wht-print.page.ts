import { Component, OnInit, inject, input, signal } from '@angular/core';
import { TaxIdPipe, thDateShort } from '../../core/util/format';
import { MoneyPipe, bahtText } from '../../core/util/money';
import { Notify } from '../../shared/notify.service';
import { ApApi, Cert } from '../ap/ap.api';
import { CompanyHeaderStore } from './company-header';
import { PrintToolbar } from './print-toolbar';

/** หนังสือรับรองการหักภาษี ณ ที่จ่าย ตามมาตรา 50 ทวิ พิมพ์ 2 ฉบับ (ผู้ถูกหัก / เก็บเป็นหลักฐาน) */
@Component({
  selector: 'app-wht-print-page',
  imports: [PrintToolbar, MoneyPipe, TaxIdPipe],
  providers: [CompanyHeaderStore],
  templateUrl: './wht-print.page.html',
  styleUrls: ['./print.scss', './wht-print.page.scss'],
})
export class WhtPrintPage implements OnInit {
  private readonly api = inject(ApApi);
  private readonly notify = inject(Notify);
  readonly store = inject(CompanyHeaderStore);
  readonly id = input.required<string>();
  readonly c = signal<Cert | null>(null);
  readonly date = thDateShort;
  readonly words = bahtText;
  readonly copies = [
    { no: 1, label: 'สำหรับผู้ถูกหักภาษี ณ ที่จ่าย ใช้แนบพร้อมกับแบบแสดงรายการภาษี' },
    { no: 2, label: 'สำหรับผู้ถูกหักภาษี ณ ที่จ่าย เก็บไว้เป็นหลักฐาน' },
  ];
  readonly rows = [
    { no: 1, text: '1. เงินเดือน ค่าจ้าง เบี้ยเลี้ยง โบนัส ฯลฯ ตามมาตรา 40 (1)' },
    { no: 2, text: '2. ค่าธรรมเนียม ค่านายหน้า ฯลฯ ตามมาตรา 40 (2)' },
    { no: 3, text: '3. ค่าแห่งลิขสิทธิ์ ฯลฯ ตามมาตรา 40 (3)' },
    { no: 4, text: '4. ดอกเบี้ย เงินปันผล ฯลฯ ตามมาตรา 40 (4)' },
    { no: 5, text: '5. การจ่ายเงินได้ที่ต้องหักภาษี ณ ที่จ่าย ตามคำสั่งกรมสรรพากรที่ออกตามมาตรา 3 เตรส เช่น รางวัล ค่าแห่งการโฆษณา ค่าเช่า ค่าขนส่ง ค่าบริการ ค่าเบี้ยประกันวินาศภัย ค่าจ้างทำของ ฯลฯ' },
    { no: 6, text: '6. อื่น ๆ (ระบุ)' },
  ];

  ngOnInit(): void {
    this.store.load();
    this.api.certificate(this.id()).subscribe({ next: (c) => this.c.set(c), error: (e) => this.notify.error(e) });
  }

  /** แถวประเภทเงินได้: งานรับเหมา ค่าบริการ ค่าเช่า ค่าขนส่ง อยู่ข้อ 5 นอกนั้นข้อ 6 */
  row(c: Cert): number {
    return /ค่าจ้าง|บริการ|เช่า|ขนส่ง|โฆษณา|รับเหมา/.test(c.incomeType) ? 5 : 6;
  }

  close(): void {
    window.close();
    history.back();
  }
}
