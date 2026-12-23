import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { Perm } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ThDatePipe } from '../../core/util/format';
import { MoneyPipe } from '../../core/util/money';
import { Notify } from '../../shared/notify.service';
import { prompt } from '../../shared/prompt-dialog';
import { SurveyDialog } from './service-dialogs';
import { ServiceApi, WARRANTY_STATE, WarrantyRow } from './service.api';

@Component({
  selector: 'app-warranty-page',
  imports: [FormsModule, RouterLink, MatButtonModule, MatButtonToggleModule, MatIconModule, ThDatePipe, MoneyPipe],
  templateUrl: './warranty.page.html',
  styleUrls: ['../../shared/doc.scss', './warranty.page.scss'],
})
export class WarrantyPage implements OnInit {
  private readonly api = inject(ServiceApi);
  private readonly notify = inject(Notify);
  private readonly dialog = inject(MatDialog);
  readonly canWrite = inject(AuthService).can(Perm.SERVICE_WRITE);
  readonly ws = WARRANTY_STATE;
  readonly rows = signal<WarrantyRow[]>([]);
  state = '';

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.warranties(this.state || undefined).subscribe({ next: (r) => this.rows.set(r), error: (e) => this.notify.error(e) });
  }

  override(r: WarrantyRow): void {
    prompt(this.dialog, {
      title: `วันสิ้นสุดรับประกัน ${r.code}`,
      message: 'รูปแบบ ปปปป-ดด-วว (ค.ศ.) เว้นว่างเพื่อกลับไปคำนวณจากสัญญา',
      label: 'วันสิ้นสุด',
      value: r.overridden ? (r.warrantyEnd ?? '') : '',
      confirmText: 'บันทึก',
    }).subscribe((v) => {
      if (v === undefined) return;
      if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v.trim())) {
        this.notify.error('รูปแบบวันที่ไม่ถูกต้อง ใช้ ปปปป-ดด-วว');
        return;
      }
      this.api.setWarranty(r.projectId, v.trim() || null).subscribe({ next: () => this.load(), error: (e) => this.notify.error(e) });
    });
  }

  survey(r: WarrantyRow): void {
    this.dialog
      .open(SurveyDialog, { data: { projectId: r.projectId, label: `${r.code} ${r.name} · ${r.customerName}` }, maxWidth: '96vw' })
      .afterClosed()
      .subscribe((s) => s && this.notify.ok('บันทึกความพึงพอใจแล้ว'));
  }
}
