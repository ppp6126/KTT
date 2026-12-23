import { Component, computed, input, signal } from '@angular/core';
import { thDate, thDateShort } from '../../core/util/format';
import { CurvePoint } from './projects.api';

interface Pt {
  x: number;
  y: number;
  v: number;
  date: string;
}

/**
 * S-Curve ความคืบหน้าสะสม: แผน (เส้นประสีน้ำเงิน) เทียบ จริง (เส้นทึบสีส้ม)
 * แกน Y เดียว 0–100% ; ชี้เมาส์เพื่อดูค่ารายวัน ; มีตารางข้อมูลให้ screen reader
 */
@Component({
  selector: 'app-s-curve',
  templateUrl: './s-curve.html',
  styleUrl: './s-curve.scss',
})
export class SCurve {
  readonly points = input<CurvePoint[]>([]);
  readonly today = input<string | null>(null);
  readonly hoverIdx = signal<number | null>(null);

  readonly W = 640;
  readonly H = 240;
  readonly L = 40;
  readonly R = 12;
  readonly T = 10;
  readonly B = 24;

  y(v: number): number {
    return this.T + (1 - v / 100) * (this.H - this.T - this.B);
  }

  readonly geo = computed(() => {
    const pts = this.points();
    if (pts.length < 2) return null;
    const t0 = new Date(`${pts[0].date}T00:00:00`).getTime();
    const t1 = new Date(`${pts[pts.length - 1].date}T00:00:00`).getTime();
    const span = Math.max(1, t1 - t0);
    const x = (d: string) => this.L + ((new Date(`${d}T00:00:00`).getTime() - t0) / span) * (this.W - this.L - this.R);
    const plan: Pt[] = [];
    const act: Pt[] = [];
    for (const p of pts) {
      if (p.plannedPct !== null) plan.push({ x: x(p.date), y: this.y(p.plannedPct), v: p.plannedPct, date: p.date });
      if (p.actualPct !== null) act.push({ x: x(p.date), y: this.y(p.actualPct), v: p.actualPct, date: p.date });
    }
    const path = (a: Pt[]) => a.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const ticks = 5;
    const xTicks = Array.from({ length: ticks }, (_, i) => {
      const t = t0 + (span * i) / (ticks - 1);
      const d = new Date(t);
      return { x: this.L + (i / (ticks - 1)) * (this.W - this.L - this.R), label: thDateShort(d) };
    });
    const today = this.today();
    const tt = today ? new Date(`${today}T00:00:00`).getTime() : null;
    const todayX = tt !== null && tt >= t0 && tt <= t1 ? x(today!) : null;
    // ค่าที่ใช้แสดงตอนชี้: เติมค่าล่าสุดที่ทราบของแต่ละเส้น
    let lastP: number | null = null;
    let lastA: number | null = null;
    const hover = pts.map((p) => {
      if (p.plannedPct !== null) lastP = p.plannedPct;
      if (p.actualPct !== null) lastA = p.actualPct;
      return { x: x(p.date), label: thDate(p.date), plan: lastP, act: p.actualPct ?? (today && p.date <= today ? lastA : null) };
    });
    return {
      planPath: path(plan),
      actPath: path(act),
      actLast: act.length ? act[act.length - 1] : null,
      lastPlan: plan.length ? plan[plan.length - 1].v : 0,
      lastAct: act.length ? act[act.length - 1].v : 0,
      xTicks,
      todayX,
      hover,
    };
  });

  hover(e: MouseEvent): void {
    const g = this.geo();
    if (!g) return;
    const svg = e.currentTarget as SVGSVGElement;
    const rect = svg.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * this.W;
    let best = 0;
    let bd = Infinity;
    g.hover.forEach((h, i) => {
      const d = Math.abs(h.x - px);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    this.hoverIdx.set(best);
  }
}
