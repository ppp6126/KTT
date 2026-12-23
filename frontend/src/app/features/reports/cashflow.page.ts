import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { ThDatePipe, addDaysIso, thDateShort } from '../../core/util/format';
import { MoneyPipe, money } from '../../core/util/money';
import { Notify } from '../../shared/notify.service';
import { ApApi, CashFlow, CashWeek } from '../ap/ap.api';

const IN = '#2a78d6';
const OUT = '#eb6834';

/** ประมาณการกระแสเงินสดรายสัปดาห์ จากลูกหนี้ที่ครบกำหนด งวดที่จะวางบิล และเจ้าหนี้ที่ครบกำหนดจ่าย */
@Component({
  selector: 'app-cashflow-page',
  imports: [FormsModule, MatButtonToggleModule, MatIconModule, MoneyPipe, ThDatePipe],
  templateUrl: './cashflow.page.html',
  styleUrls: ['../../shared/doc.scss', './cashflow.page.scss'],
})
export class CashflowPage implements OnInit {
  private readonly api = inject(ApApi);
  private readonly notify = inject(Notify);
  readonly IN = IN;
  readonly OUT = OUT;
  readonly W = 760;
  readonly H = 240;
  readonly PADL = 56;
  readonly PADB = 24;
  readonly weeks = signal(12);
  readonly cf = signal<CashFlow | null>(null);
  readonly open = signal<string | null>(null);
  readonly hover = signal<number | null>(null);

  readonly totals = computed(() => {
    const r = this.cf()?.rows ?? [];
    return { in: r.reduce((s, w) => s + w.inflow, 0), out: r.reduce((s, w) => s + w.outflow, 0), net: r.length ? r[r.length - 1].cumulative : 0 };
  });

  private readonly domain = computed(() => {
    const r = this.cf()?.rows ?? [];
    const hi = Math.max(1, ...r.map((w) => Math.max(w.inflow, w.outflow, w.cumulative)));
    const lo = Math.min(0, ...r.map((w) => w.cumulative));
    return { hi: this.nice(hi), lo: lo < 0 ? -this.nice(-lo) : 0 };
  });

  readonly ticks = computed(() => {
    const { hi, lo } = this.domain();
    const t = [lo, 0, hi / 2, hi].filter((v, i, a) => a.indexOf(v) === i);
    return t.map((v) => ({ v, label: this.short(v) }));
  });

  readonly labelEvery = computed(() => Math.ceil((this.cf()?.rows.length ?? 1) / 13));

  readonly bars = computed(() => {
    const r = this.cf()?.rows ?? [];
    const slot = (this.W - this.PADL) / Math.max(1, r.length);
    const bw = Math.min(18, (slot - 6) / 2);
    return r.map((w, i) => {
      const x = this.PADL + slot * i;
      const cx = x + slot / 2;
      return {
        week: w.weekStart,
        label: thDateShort(w.weekStart).replace(/ \d+$/, ''),
        x,
        slot,
        in: w.inflow,
        out: w.outflow,
        cum: w.cumulative,
        inPath: this.bar(cx - bw - 1, bw, w.inflow),
        outPath: this.bar(cx + 1, bw, w.outflow),
      };
    });
  });

  readonly cumPath = computed(() =>
    this.bars()
      .map((b, i) => `${i ? 'L' : 'M'}${b.x + b.slot / 2},${this.y(b.cum)}`)
      .join(' '),
  );

  readonly ariaLabel = computed(() =>
    this.bars()
      .map((b) => `${b.label}: เข้า ${money(b.in)} ออก ${money(b.out)}`)
      .join('; '),
  );

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.cashFlow(this.weeks()).subscribe({ next: (c) => this.cf.set(c), error: (e) => this.notify.error(e) });
  }

  toggle(w: CashWeek): void {
    this.open.set(this.open() === w.weekStart ? null : w.weekStart);
  }

  end(w: CashWeek): string {
    return addDaysIso(w.weekStart, 6);
  }

  y(v: number): number {
    const { hi, lo } = this.domain();
    return this.H - this.PADB - ((v - lo) / (hi - lo || 1)) * (this.H - this.PADB - 8);
  }

  private bar(x: number, w: number, v: number): string {
    if (v <= 0) return '';
    const y0 = this.y(0);
    const y1 = this.y(v);
    const r = Math.min(4, (y0 - y1) / 2, w / 2);
    return `M${x},${y0} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + w - r} Q${x + w},${y1} ${x + w},${y1 + r} V${y0} Z`;
  }

  private nice(v: number): number {
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    return Math.ceil(v / p) * p;
  }

  private short(v: number): string {
    const a = Math.abs(v);
    const s = a >= 1_000_000 ? (a / 1_000_000).toLocaleString('th-TH', { maximumFractionDigits: 1 }) + 'M' : a >= 1000 ? Math.round(a / 1000) + 'k' : String(Math.round(a));
    return v < 0 ? '−' + s : s;
  }
}
