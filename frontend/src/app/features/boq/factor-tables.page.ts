import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Perm } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { confirmAction } from '../../shared/confirm-dialog';
import { Notify } from '../../shared/notify.service';
import { BoqApi, FactorTable } from './boq.api';

interface Draft {
  id: string | null;
  name: string;
  workType: string;
  advancePct: number | null;
  retentionPct: number | null;
  interestPct: number | null;
  vatPct: number | null;
  note: string | null;
  rows: { cost: number; factor: number }[];
}

/** ตาราง Factor F ตามหลักเกณฑ์ราคากลางงานก่อสร้าง (กรอกจากเอกสารกรมบัญชีกลางฉบับที่ใช้) */
@Component({
  selector: 'app-factor-tables-page',
  imports: [FormsModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule],
  templateUrl: './factor-tables.page.html',
  styleUrl: './factor-tables.page.scss',
})
export class FactorTablesPage implements OnInit {
  private readonly api = inject(BoqApi);
  private readonly notify = inject(Notify);
  private readonly dialog = inject(MatDialog);
  private readonly auth = inject(AuthService);
  readonly tables = signal<FactorTable[]>([]);
  readonly draft = signal<Draft | null>(null);
  readonly canWrite = computed(() => this.auth.can(Perm.BOQ_WRITE));
  tryCost = 5_000_000;

  ngOnInit(): void {
    this.load();
  }

  load(selectId?: string): void {
    this.api.factorTables().subscribe((t) => {
      this.tables.set(t);
      const pick = t.find((x) => x.id === selectId) ?? t[0];
      if (pick) this.select(pick);
    });
  }

  select(t: FactorTable): void {
    this.draft.set({ ...t, rows: t.rows.map((r) => ({ cost: Number(r.cost), factor: Number(r.factor) })) });
  }

  newTable(): void {
    this.draft.set({
      id: null,
      name: '',
      workType: 'building',
      advancePct: 0,
      retentionPct: 0,
      interestPct: null,
      vatPct: 7,
      note: null,
      rows: [{ cost: 500000, factor: 1 }],
    });
  }

  interpolate(d: Draft, cost: number): string {
    const rows = [...d.rows].filter((r) => r.cost !== null && r.factor !== null).sort((a, b) => a.cost - b.cost);
    if (!rows.length) return '–';
    let f: number;
    if (cost <= rows[0].cost) f = rows[0].factor;
    else if (cost >= rows[rows.length - 1].cost) f = rows[rows.length - 1].factor;
    else {
      const i = rows.findIndex((r) => r.cost >= cost);
      const lo = rows[i - 1];
      const hi = rows[i];
      f = lo.factor - ((lo.factor - hi.factor) * (cost - lo.cost)) / (hi.cost - lo.cost);
    }
    return f.toFixed(4);
  }

  save(d: Draft): void {
    if (!d.name.trim() || !d.rows.length) {
      this.notify.error(null, 'กรุณากรอกชื่อตารางและอย่างน้อย 1 ช่วง');
      return;
    }
    const { id, ...body } = d;
    this.api.saveFactorTable(id, { ...body, rows: d.rows.map((r) => ({ cost: Number(r.cost), factor: Number(r.factor) })) }).subscribe({
      next: (t) => {
        this.notify.ok('บันทึกตารางแล้ว');
        this.load(t.id);
      },
      error: (e) => this.notify.error(e),
    });
  }

  remove(d: Draft): void {
    if (!d.id) return;
    confirmAction(this.dialog, { title: 'ลบตาราง', message: `ลบ "${d.name}"`, confirmText: 'ลบ', danger: true }).subscribe(
      (ok) =>
        ok &&
        this.api.deleteFactorTable(d.id!).subscribe({
          next: () => {
            this.draft.set(null);
            this.load();
          },
          error: (e) => this.notify.error(e),
        }),
    );
  }
}
