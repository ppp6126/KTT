import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { ThDatePipe } from '../../core/util/format';
import { confirmAction } from '../../shared/confirm-dialog';
import { FileService, fileSize } from '../../shared/files';
import { Notify } from '../../shared/notify.service';
import { BackupApi, BackupRun, BackupSettings } from './backup.api';

@Component({
  selector: 'app-backup-page',
  imports: [FormsModule, MatButtonModule, MatCheckboxModule, MatIconModule, MatFormFieldModule, MatInputModule, MatProgressBarModule, ThDatePipe],
  templateUrl: './backup.page.html',
  styleUrls: ['../../shared/doc.scss', './backup.page.scss'],
})
export class BackupPage implements OnInit {
  private readonly api = inject(BackupApi);
  private readonly files = inject(FileService);
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(Notify);
  readonly runs = signal<BackupRun[]>([]);
  readonly settings = signal<BackupSettings | null>(null);
  readonly busy = signal(false);
  readonly size = fileSize;
  includeFiles = false;

  ngOnInit(): void {
    this.load();
    this.api.settings().subscribe((s) => this.settings.set(s));
  }

  load(): void {
    this.api.runs().subscribe({ next: (r) => this.runs.set(r), error: (e) => this.notify.error(e) });
  }

  run(): void {
    this.busy.set(true);
    this.api.run(this.includeFiles).subscribe({
      next: (r) => {
        this.busy.set(false);
        this.load();
        if (r.status === 'ok') this.notify.ok(`สำรองแล้ว ${r.tableCount} ตาราง ${r.rowCount?.toLocaleString('th-TH')} แถว`);
        else this.notify.error(r.error ?? 'สำรองไม่สำเร็จ');
      },
      error: (e) => {
        this.busy.set(false);
        this.notify.error(e);
      },
    });
  }

  saveSettings(s: BackupSettings): void {
    this.api.saveSettings(s.scheduled, Number(s.keepDays) || 30).subscribe({
      next: (r) => {
        this.settings.set(r);
        this.notify.ok('บันทึกแล้ว');
      },
      error: (e) => this.notify.error(e),
    });
  }

  download(r: BackupRun): void {
    this.files.download(`/api/backups/${r.id}/file`, r.fileName ?? 'ktt-backup.zip');
  }

  remove(r: BackupRun): void {
    confirmAction(this.dialog, { title: 'ลบไฟล์สำรอง', message: `ลบ ${r.fileName ?? 'รายการนี้'}? ลบแล้วกู้คืนไม่ได้`, confirmText: 'ลบ', danger: true }).subscribe(
      (ok) => ok && this.api.remove(r.id).subscribe({ next: () => this.load(), error: (e) => this.notify.error(e) }),
    );
  }
}
