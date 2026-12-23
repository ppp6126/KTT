import { Component, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { Router } from '@angular/router';
import { Subject, debounceTime } from 'rxjs';
import { Perm } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ThDatePipe } from '../../core/util/format';
import { MoneyPipe } from '../../core/util/money';
import { Notify } from '../../shared/notify.service';
import { TicketDialog } from './service-dialogs';
import { ServiceApi, TICKET_CATEGORY, TICKET_PRIORITY, TICKET_STATUS, TicketRow, TicketStats } from './service.api';

@Component({
  selector: 'app-tickets-page',
  imports: [FormsModule, MatButtonModule, MatButtonToggleModule, MatIconModule, MatFormFieldModule, MatInputModule, MatPaginatorModule, ThDatePipe, MoneyPipe],
  templateUrl: './tickets.page.html',
  styleUrls: ['../../shared/doc.scss', './tickets.page.scss'],
})
export class TicketsPage implements OnInit {
  private readonly api = inject(ServiceApi);
  private readonly notify = inject(Notify);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  readonly canWrite = inject(AuthService).can(Perm.SERVICE_WRITE);
  readonly st = TICKET_STATUS;
  readonly pri = TICKET_PRIORITY;
  readonly cat = TICKET_CATEGORY;
  readonly rows = signal<TicketRow[]>([]);
  readonly stats = signal<TicketStats | null>(null);
  readonly total = signal(0);
  readonly search$ = new Subject<void>();
  status = 'active';
  q = '';
  page = 0;
  size = 20;

  constructor() {
    this.search$.pipe(debounceTime(300), takeUntilDestroyed()).subscribe(() => {
      this.page = 0;
      this.load();
    });
  }

  ngOnInit(): void {
    this.load();
    this.api.stats().subscribe((s) => this.stats.set(s));
  }

  active(s: string): boolean {
    return s === 'open' || s === 'scheduled' || s === 'in_progress';
  }

  load(): void {
    this.api.tickets({ status: this.status, q: this.q.trim(), page: this.page, size: this.size }).subscribe({
      next: (r) => (this.rows.set(r.items), this.total.set(r.total)),
      error: (e) => this.notify.error(e),
    });
  }

  onPage(e: PageEvent): void {
    this.page = e.pageIndex;
    this.size = e.pageSize;
    this.load();
  }

  open(t: TicketRow): void {
    this.router.navigate(['/service/tickets', t.id]);
  }

  create(): void {
    this.dialog
      .open(TicketDialog, { data: null, maxWidth: '96vw' })
      .afterClosed()
      .subscribe((t) => {
        if (!t) return;
        this.notify.ok(`รับแจ้ง ${t.docNo} แล้ว (${t.inWarranty ? 'อยู่ในระยะรับประกัน' : 'นอกระยะรับประกัน'})`);
        this.router.navigate(['/service/tickets', t.id]);
      });
  }
}
