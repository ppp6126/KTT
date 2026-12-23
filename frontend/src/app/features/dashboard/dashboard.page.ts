import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { ThDatePipe } from '../../core/util/format';
import { MoneyPipe, money } from '../../core/util/money';
import { Notify } from '../../shared/notify.service';
import { LEAD_STATUS_LABEL } from '../leads/leads.api';
import { ProgressBar } from '../projects/progress-bar';
import { Dashboard, DashboardApi } from './dashboard.api';

const TH_MONTH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

/** สีชุดข้อมูลตามลำดับ palette ที่ตรวจแล้ว: วางบิล (1) ต้นทุน (2) รับเงิน (3) */
const BILLED = '#2a78d6';
const COST = '#eb6834';
const RECEIVED = '#1baf7a';

function short(v: number): string {
  const a = Math.abs(v);
  const s = a >= 1_000_000 ? (a / 1_000_000).toLocaleString('th-TH', { maximumFractionDigits: 1 }) + 'M' : a >= 1000 ? Math.round(a / 1000) + 'k' : String(Math.round(a));
  return (v < 0 ? '−' : '') + s;
}

@Component({
  selector: 'app-dashboard-page',
  imports: [RouterLink, MatButtonModule, MatIconModule, MoneyPipe, ThDatePipe, ProgressBar],
  templateUrl: './dashboard.page.html',
  styleUrls: ['../../shared/doc.scss', './dashboard.page.scss'],
})
export class DashboardPage implements OnInit {
  private readonly api = inject(DashboardApi);
  private readonly notify = inject(Notify);
  readonly d = signal<Dashboard | null>(null);
  readonly hover = signal<number | null>(null);
  readonly leadLabel = LEAD_STATUS_LABEL;
  readonly BILLED = BILLED;
  readonly COST = COST;
  readonly RECEIVED = RECEIVED;
  readonly short = short;
  readonly W = 760;
  readonly H = 250;
  readonly PADL = 52;
  readonly PADB = 24;

  private readonly max = computed(() => {
    const m = this.d()?.months ?? [];
    const v = Math.max(1, ...m.map((x) => Math.max(x.billed, x.cost ?? 0, x.received)));
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    return Math.ceil(v / p) * p;
  });
  readonly ticks = computed(() => [0, this.max() / 2, this.max()]);
  readonly bars = computed(() => {
    const m = this.d()?.months ?? [];
    const slot = (this.W - this.PADL) / Math.max(1, m.length);
    const bw = Math.min(16, (slot - 8) / 2);
    return m.map((v, i) => {
      const x = this.PADL + slot * i;
      const cx = x + slot / 2;
      const [yy, mm] = v.month.split('-').map(Number);
      return { month: v.month, label: `${TH_MONTH[mm - 1]} ${String(yy + 543).slice(2)}`, x, slot, v, billed: this.bar(cx - bw - 1, bw, v.billed), cost: this.bar(cx + 1, bw, v.cost ?? 0) };
    });
  });
  readonly recPath = computed(() =>
    this.bars()
      .map((b, i) => `${i ? 'L' : 'M'}${b.x + b.slot / 2},${this.y(b.v.received)}`)
      .join(' '),
  );
  readonly chartLabel = computed(() =>
    this.bars()
      .map((b) => `${b.label}: วางบิล ${money(b.v.billed)} ต้นทุน ${money(b.v.cost)} รับเงิน ${money(b.v.received)}`)
      .join('; '),
  );
  readonly maxLead = computed(() => Math.max(1, ...(this.d()?.pipeline.leads ?? []).map((s) => s.count)));
  readonly alerts = computed(() => {
    const a = this.d()?.alerts;
    if (!a) return [];
    return [
      { label: 'เอกสารรออนุมัติ', count: a.approvalsPending, icon: 'approval', tone: 'info', link: '/approvals' },
      { label: 'งวดงานพร้อมวางบิล', count: a.milestonesReady, icon: 'request_quote', tone: 'info', link: '/contracts' },
      { label: 'ลูกหนี้เกินกำหนด (ใบ)', count: a.overdueReceivables, icon: 'error', tone: 'danger', link: '/finance/receivables' },
      { label: 'เจ้าหนี้เกินกำหนด (ใบ)', count: a.overduePayables, icon: 'warning', tone: 'warn', link: '/ap' },
      { label: 'ใบอนุญาตหมดอายุแล้ว', count: a.permitsExpired, icon: 'gpp_bad', tone: 'danger', link: '/permits' },
      { label: 'ใบอนุญาตใกล้หมดอายุ', count: a.permitsSoon, icon: 'schedule', tone: 'warn', link: '/permits' },
      { label: 'งานแจ้งซ่อมค้าง', count: a.ticketsOpen, icon: 'home_repair_service', tone: a.ticketsUrgent ? 'danger' : 'info', link: '/service/tickets' },
      { label: 'วัสดุต่ำกว่าจุดสั่งซื้อ', count: a.lowStock, icon: 'inventory_2', tone: 'warn', link: '/stock' },
    ];
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.get().subscribe({ next: (d) => this.d.set(d), error: (e) => this.notify.error(e) });
  }

  y(v: number): number {
    return this.H - this.PADB - (v / this.max()) * (this.H - this.PADB - 8);
  }

  private bar(x: number, w: number, v: number): string {
    if (v <= 0) return '';
    const y0 = this.y(0);
    const y1 = this.y(v);
    const r = Math.min(4, (y0 - y1) / 2, w / 2);
    return `M${x},${y0} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + w - r} Q${x + w},${y1} ${x + w},${y1 + r} V${y0} Z`;
  }
}
