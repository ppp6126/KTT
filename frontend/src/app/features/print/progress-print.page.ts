import { Component, OnDestroy, OnInit, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { addDaysIso, thDateLong, thDateShort, todayIso } from '../../core/util/format';
import { FileService } from '../../shared/files';
import { Notify } from '../../shared/notify.service';
import { ProgressBar } from '../projects/progress-bar';
import { ISSUE_STATUS, ProgressReport, ProjectsApi, SEVERITY, WEATHER } from '../projects/projects.api';
import { SCurve } from '../projects/s-curve';
import { CompanyHeaderStore } from './company-header';
import { PrintToolbar } from './print-toolbar';

/** รายงานความคืบหน้าโครงการสำหรับส่งลูกค้า (เลือกช่วงวันที่ได้) */
@Component({
  selector: 'app-progress-print-page',
  imports: [FormsModule, PrintToolbar, SCurve, ProgressBar],
  providers: [CompanyHeaderStore],
  templateUrl: './progress-print.page.html',
  styleUrls: ['./print.scss', './progress-print.page.scss'],
})
export class ProgressPrintPage implements OnInit, OnDestroy {
  private readonly api = inject(ProjectsApi);
  private readonly files = inject(FileService);
  private readonly notify = inject(Notify);
  readonly store = inject(CompanyHeaderStore);
  readonly id = input.required<string>();
  readonly r = signal<ProgressReport | null>(null);
  readonly photos = signal<{ id: string; url: string; name: string; date: string }[]>([]);
  readonly w = WEATHER;
  readonly sev = SEVERITY;
  readonly ist = ISSUE_STATUS;
  from = addDaysIso(todayIso(), -6);
  to = todayIso();
  showMoney = false;

  ngOnInit(): void {
    this.store.load();
    this.load();
  }

  load(): void {
    this.api.progressReport(this.id(), this.from, this.to).subscribe({
      next: (r) => {
        this.r.set(r);
        this.revoke();
        this.photos.set([]);
        for (const ph of r.photos) {
          this.files.objectUrl(`/api/attachments/${ph.id}/file`).subscribe((url) =>
            this.photos.update((l) => [...l, { id: ph.id, url, name: ph.fileName, date: ph.date }]),
          );
        }
      },
      error: (e) => this.notify.error(e),
    });
  }

  short(d: string | null): string {
    return d ? thDateShort(d) : '-';
  }

  long(d: string): string {
    return thDateLong(d);
  }

  money(v: number): string {
    return v.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  abs(v: number): number {
    return Math.abs(Math.round(v * 100) / 100);
  }

  private revoke(): void {
    this.photos().forEach((p) => URL.revokeObjectURL(p.url));
  }

  ngOnDestroy(): void {
    this.revoke();
  }

  close(): void {
    window.close();
    history.back();
  }
}
