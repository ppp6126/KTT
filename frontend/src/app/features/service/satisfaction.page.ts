import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { Perm } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ThDatePipe, todayIso } from '../../core/util/format';
import { confirmAction } from '../../shared/confirm-dialog';
import { Notify } from '../../shared/notify.service';
import { SurveyDialog } from './service-dialogs';
import { SURVEY_METHOD, ServiceApi, Survey, SurveySummary } from './service.api';

@Component({
  selector: 'app-satisfaction-page',
  imports: [FormsModule, RouterLink, MatButtonModule, MatButtonToggleModule, MatIconModule, ThDatePipe],
  templateUrl: './satisfaction.page.html',
  styleUrls: ['../../shared/doc.scss', './satisfaction.page.scss'],
})
export class SatisfactionPage implements OnInit {
  private readonly api = inject(ServiceApi);
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(Notify);
  readonly canWrite = inject(AuthService).can(Perm.SERVICE_WRITE);
  readonly method = SURVEY_METHOD;
  readonly range = signal<'12m' | 'ytd' | 'all'>('12m');
  readonly sum = signal<SurveySummary | null>(null);
  readonly list = signal<Survey[]>([]);
  readonly aspects = computed(() => {
    const s = this.sum();
    if (!s) return [];
    return [
      { label: 'คุณภาพงาน', value: s.quality },
      { label: 'ตรงต่อเวลา', value: s.timeliness },
      { label: 'การสื่อสาร', value: s.communication },
      { label: 'ความสะอาดเรียบร้อย', value: s.cleanliness },
      { label: 'โดยรวม', value: s.overall },
    ];
  });

  ngOnInit(): void {
    this.load();
  }

  private from(): string {
    const t = todayIso();
    if (this.range() === 'ytd') return t.slice(0, 4) + '-01-01';
    if (this.range() === 'all') return '2000-01-01';
    const d = new Date(t + 'T00:00:00');
    d.setFullYear(d.getFullYear() - 1);
    return d.toISOString().slice(0, 10);
  }

  load(): void {
    const from = this.from();
    const to = todayIso();
    this.api.summary(from, to).subscribe({ next: (s) => this.sum.set(s), error: (e) => this.notify.error(e) });
    this.api.surveys({ from, to }).subscribe((l) => this.list.set(l));
  }

  add(): void {
    this.dialog
      .open(SurveyDialog, { data: null, maxWidth: '96vw' })
      .afterClosed()
      .subscribe((r) => r && this.load());
  }

  remove(r: Survey): void {
    confirmAction(this.dialog, { title: 'ลบผลสอบถาม', message: `ลบผลสอบถามของ ${r.customerName} วันที่ ${r.surveyDate}?`, confirmText: 'ลบ', danger: true }).subscribe(
      (ok) => ok && this.api.removeSurvey(r.id).subscribe({ next: () => this.load(), error: (e) => this.notify.error(e) }),
    );
  }
}
