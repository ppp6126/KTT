import { Component, computed, input } from '@angular/core';

/**
 * แถบความคืบหน้า: แถบทึบ = จริง, เส้นตั้ง = แผน ณ วันนี้
 * สีเขียวเมื่อเร็วกว่า/ตามแผน, ส้มเมื่อช้ากว่าแผนไม่เกิน 10 จุด, แดงเมื่อช้ากว่านั้น
 */
@Component({
  selector: 'app-progress-bar',
  templateUrl: './progress-bar.html',
  styleUrl: './progress-bar.scss',
})
export class ProgressBar {
  readonly actual = input(0);
  readonly planned = input(0);
  readonly gap = computed(() => Math.round((this.actual() - this.planned()) * 100) / 100);
  readonly tone = computed(() => (this.gap() >= 0 ? '' : this.gap() >= -10 ? 'warn' : 'danger'));

  clamp(v: number): number {
    return Math.max(0, Math.min(100, v || 0));
  }
}
