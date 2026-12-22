import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { Perm } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ThDatePipe } from '../../core/util/format';
import { confirmAction } from '../../shared/confirm-dialog';
import { Notify } from '../../shared/notify.service';
import { JOB_TYPES } from '../leads/leads.api';
import { BoqApi, TemplateSummary } from './boq.api';

@Component({
  selector: 'app-templates-page',
  imports: [RouterLink, MatButtonModule, MatIconModule, ThDatePipe],
  templateUrl: './templates.page.html',
  styleUrl: './templates.page.scss',
})
export class TemplatesPage implements OnInit {
  private readonly api = inject(BoqApi);
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(Notify);
  private readonly auth = inject(AuthService);
  readonly items = signal<TemplateSummary[]>([]);
  readonly jobTypes = JOB_TYPES;
  readonly canWrite = computed(() => this.auth.can(Perm.BOQ_WRITE));

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.templates().subscribe({ next: (t) => this.items.set(t), error: (e) => this.notify.error(e) });
  }

  remove(t: TemplateSummary): void {
    confirmAction(this.dialog, { title: 'ลบแม่แบบ', message: `ลบ "${t.name}" (BOQ ที่สร้างไปแล้วไม่เปลี่ยน)`, confirmText: 'ลบ', danger: true })
      .subscribe((ok) => ok && this.api.deleteTemplate(t.id).subscribe({ next: () => this.load(), error: (e) => this.notify.error(e) }));
  }
}
