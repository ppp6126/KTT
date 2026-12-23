import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { FormsModule } from '@angular/forms';
import { MoneyPipe, QtyPipe, money } from '../../core/util/money';
import { Notify } from '../../shared/notify.service';
import { ApApi, ProjectCost, UsageRow } from '../ap/ap.api';

/** สีหมวดต้นทุน เรียงตามลำดับ palette ที่ผ่านการตรวจแล้ว (ห้ามสลับลำดับ) */
export const COST_SERIES = [
  { key: 'material', label: 'วัสดุ', color: '#2a78d6' },
  { key: 'subcontract', label: 'ผู้รับเหมาช่วง', color: '#eb6834' },
  { key: 'labor', label: 'ค่าแรง', color: '#1baf7a' },
  { key: 'other', label: 'อื่น ๆ', color: '#eda100' },
] as const;

type SeriesKey = (typeof COST_SERIES)[number]['key'];

const TH_MONTH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

function monthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return `${TH_MONTH[m - 1]} ${String(y + 543).slice(2)}`;
}

/** ต้นทุนโครงการ: เทียบงบประมาณ (BOQ) กับต้นทุนจริงและภาระผูกพัน แยกหมวดและรายเดือน */
@Component({
  selector: 'app-project-cost',
  imports: [FormsModule, MatButtonToggleModule, MoneyPipe, QtyPipe],
  templateUrl: './project-cost.html',
  styleUrls: ['../../shared/doc.scss', './project-cost.scss'],
})
export class ProjectCostView implements OnInit {
  private readonly api = inject(ApApi);
  private readonly notify = inject(Notify);
  readonly projectId = input.required<string>();
  readonly c = signal<ProjectCost | null>(null);
  readonly usage = signal<UsageRow[]>([]);
  readonly hover = signal<number | null>(null);
  readonly series = COST_SERIES;
  readonly usageFilter = signal<'all' | 'over'>('all');

  readonly W = 600;
  readonly H = 220;
  readonly PADL = 52;
  readonly PADB = 24;

  private readonly maxTotal = computed(() => {
    const m = this.c()?.months ?? [];
    return Math.max(1, ...m.map((x) => x.material + x.subcontract + x.labor + x.other));
  });

  readonly ticks = computed(() => {
    const max = this.niceMax();
    return [0, 0.5, 1].map((f) => ({ v: f, y: this.y(max * f), label: this.short(max * f) }));
  });

  private readonly niceMax = computed(() => {
    const m = this.maxTotal();
    const p = Math.pow(10, Math.floor(Math.log10(m)));
    return Math.ceil(m / p) * p;
  });

  readonly bars = computed(() => {
    const months = this.c()?.months ?? [];
    if (!months.length) return [];
    const max = this.niceMax();
    const slot = (this.W - this.PADL) / months.length;
    const w = Math.min(36, slot * 0.6);
    return months.map((mo, i) => {
      const x = this.PADL + slot * i + (slot - w) / 2;
      const values = { material: mo.material, subcontract: mo.subcontract, labor: mo.labor, other: mo.other } as Record<SeriesKey, number>;
      let acc = 0;
      const nonZero = COST_SERIES.filter((s) => values[s.key] > 0);
      const segs = nonZero.map((s, k) => {
        const y0 = this.y(acc);
        acc += values[s.key];
        // ช่องว่าง 2px ระหว่างชั้น และมุมโค้งเฉพาะปลายบนสุด
        const y1 = this.y(acc);
        const gap = k > 0 ? 2 : 0;
        const top = k === nonZero.length - 1;
        return { key: s.key, color: s.color, d: this.rect(x, y1, w, Math.max(0, y0 - y1 - gap), top) };
      });
      return { month: mo.month, label: monthLabel(mo.month), x, w, segs, values, total: acc };
    });
  });

  readonly chartLabel = computed(() => this.bars().map((b) => `${b.label} ${money(b.total)} บาท`).join(', '));

  readonly shownUsage = computed(() => {
    return this.usageFilter() === 'over' ? this.usage().filter((u) => u.usedPct === null || u.usedPct > 100) : this.usage();
  });

  ngOnInit(): void {
    this.api.projectCost(this.projectId()).subscribe({ next: (c) => this.c.set(c), error: (e) => this.notify.error(e) });
    this.api.usage(this.projectId()).subscribe({ next: (u) => this.usage.set(u), error: () => this.usage.set([]) });
  }

  private y(v: number): number {
    return this.H - this.PADB - (v / this.niceMax()) * (this.H - this.PADB - 8);
  }

  private short(v: number): string {
    if (v >= 1_000_000) return (v / 1_000_000).toLocaleString('th-TH', { maximumFractionDigits: 1 }) + 'M';
    if (v >= 1000) return (v / 1000).toLocaleString('th-TH', { maximumFractionDigits: 0 }) + 'k';
    return String(Math.round(v));
  }

  private rect(x: number, y: number, w: number, h: number, roundTop: boolean): string {
    if (h <= 0) return '';
    const r = roundTop ? Math.min(4, h, w / 2) : 0;
    return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
  }
}
