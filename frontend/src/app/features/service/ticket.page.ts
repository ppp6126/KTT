import { Component, OnInit, inject, input, signal } from '@angular/core';
import { ComponentType } from '@angular/cdk/portal';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { Router, RouterLink } from '@angular/router';
import { Perm } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ThDatePipe } from '../../core/util/format';
import { MoneyPipe } from '../../core/util/money';
import { AttachmentPanel } from '../../shared/attachment-panel';
import { confirmAction } from '../../shared/confirm-dialog';
import { Notify } from '../../shared/notify.service';
import { prompt } from '../../shared/prompt-dialog';
import { ResolveDialog, ScheduleDialog, SurveyDialog, TicketDialog } from './service-dialogs';
import { SURVEY_METHOD, ServiceApi, TICKET_CATEGORY, TICKET_CHANNEL, TICKET_PRIORITY, TICKET_STATUS, Ticket } from './service.api';

@Component({
  selector: 'app-ticket-page',
  imports: [RouterLink, MatButtonModule, MatIconModule, MatMenuModule, MoneyPipe, ThDatePipe, AttachmentPanel],
  templateUrl: './ticket.page.html',
  styleUrls: ['../../shared/doc.scss', './ticket.page.scss'],
})
export class TicketPage implements OnInit {
  private readonly api = inject(ServiceApi);
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(Notify);
  private readonly router = inject(Router);
  readonly canWrite = inject(AuthService).can(Perm.SERVICE_WRITE);
  readonly id = input.required<string>();
  readonly t = signal<Ticket | null>(null);
  readonly st = TICKET_STATUS;
  readonly pri = TICKET_PRIORITY;
  readonly cat = TICKET_CATEGORY;
  readonly channel = TICKET_CHANNEL;
  readonly method = SURVEY_METHOD;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.ticket(this.id()).subscribe({
      next: (t) => this.t.set(t),
      error: (e) => {
        this.notify.error(e);
        this.router.navigateByUrl('/service/tickets');
      },
    });
  }

  active(s: string): boolean {
    return s === 'open' || s === 'scheduled' || s === 'in_progress';
  }

  private apply = { next: (t: Ticket) => this.t.set(t), error: (e: unknown) => this.notify.error(e) };

  private dlg<C>(c: ComponentType<C>, data: unknown): void {
    this.dialog
      .open(c, { data, maxWidth: '96vw' })
      .afterClosed()
      .subscribe((r) => r && this.load());
  }

  edit(t: Ticket): void {
    this.dlg(TicketDialog, t);
  }

  schedule(t: Ticket): void {
    this.dlg(ScheduleDialog, t);
  }

  resolve(t: Ticket): void {
    this.dlg(ResolveDialog, t);
  }

  survey(t: Ticket): void {
    this.dlg(SurveyDialog, { ticketId: t.id, label: `${t.docNo} ${t.title} · ${t.customerName}` });
  }

  act(action: 'start' | 'close'): void {
    this.api.action(this.id(), action).subscribe(this.apply);
  }

  note(): void {
    prompt(this.dialog, { title: 'เพิ่มบันทึก', label: 'บันทึก', confirmText: 'บันทึก', required: true, multiline: true }).subscribe(
      (v) => v && this.api.action(this.id(), 'note', v).subscribe(this.apply),
    );
  }

  reject(): void {
    prompt(this.dialog, { title: 'ไม่รับซ่อม', message: 'เช่น เกิดจากการใช้งานผิดวิธี หรือไม่ใช่งานของบริษัท', label: 'เหตุผล', confirmText: 'ยืนยัน', required: true }).subscribe(
      (v) => v && this.api.action(this.id(), 'reject', v).subscribe(this.apply),
    );
  }

  reopen(): void {
    prompt(this.dialog, { title: 'เปิดงานใหม่', label: 'เหตุผล (เช่น ปัญหาเดิมกลับมาอีก)', confirmText: 'เปิดงาน', required: true }).subscribe(
      (v) => v && this.api.action(this.id(), 'reopen', v).subscribe(this.apply),
    );
  }

  remove(): void {
    confirmAction(this.dialog, { title: 'ลบงานแจ้งซ่อม', message: 'ใช้กรณีบันทึกผิดเท่านั้น', confirmText: 'ลบ', danger: true }).subscribe(
      (ok) => ok && this.api.remove(this.id()).subscribe({ next: () => this.router.navigateByUrl('/service/tickets'), error: (e) => this.notify.error(e) }),
    );
  }
}
