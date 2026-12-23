import { Component, OnInit, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';
import { Subject, debounceTime } from 'rxjs';
import { Perm } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ThDatePipe } from '../../core/util/format';
import { MoneyPipe } from '../../core/util/money';
import { Notify } from '../../shared/notify.service';
import { BillingNoteDialog } from './finance-dialogs';
import { DOC_STATUS, DOC_TYPE, FinanceApi, SalesDocRow } from './finance.api';

const VIEWS: Record<string, { label: string; type: string }> = {
  invoices: { label: 'ใบแจ้งหนี้', type: 'invoices' },
  billing_note: { label: 'ใบวางบิล', type: 'billing_note' },
  receipts: { label: 'ใบเสร็จ', type: 'receipts' },
  credit_note: { label: 'ใบลดหนี้', type: 'credit_note' },
  all: { label: 'ทั้งหมด', type: '' },
};

@Component({
  selector: 'app-sales-docs-page',
  imports: [FormsModule, RouterLink, MatButtonModule, MatButtonToggleModule, MatIconModule, MatMenuModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatCheckboxModule, MatPaginatorModule, ThDatePipe, MoneyPipe],
  templateUrl: './sales-docs.page.html',
  styleUrl: './sales-docs.page.scss',
})
export class SalesDocsPage implements OnInit {
  private readonly api = inject(FinanceApi);
  private readonly notify = inject(Notify);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  readonly auth = inject(AuthService);
  readonly Perm = Perm;
  readonly views = Object.entries(VIEWS);
  readonly dt = DOC_TYPE;
  readonly ds = DOC_STATUS;
  readonly statuses = Object.entries(DOC_STATUS);
  readonly rows = signal<SalesDocRow[]>([]);
  readonly total = signal(0);
  readonly search$ = new Subject<void>();
  /** ?view= */
  readonly initialView = input<string>('', { alias: 'view' });
  view = 'invoices';
  q = '';
  status = '';
  openOnly = false;
  page = 0;
  size = 20;

  constructor() {
    this.search$.pipe(debounceTime(300), takeUntilDestroyed()).subscribe(() => {
      this.page = 0;
      this.load();
    });
  }

  ngOnInit(): void {
    if (this.initialView() && VIEWS[this.initialView()]) this.view = this.initialView();
    this.load();
  }

  load(): void {
    this.api
      .list({ type: VIEWS[this.view].type, status: this.status, q: this.q.trim(), open: this.view === 'invoices' && this.openOnly, page: this.page, size: this.size })
      .subscribe({
        next: (r) => {
          this.rows.set(r.items);
          this.total.set(r.total);
        },
        error: (e) => this.notify.error(e),
      });
  }

  onPage(e: PageEvent): void {
    this.page = e.pageIndex;
    this.size = e.pageSize;
    this.load();
  }

  open(r: SalesDocRow): void {
    this.router.navigate(['/finance/docs', r.id]);
  }

  billingNote(): void {
    this.dialog
      .open(BillingNoteDialog, { data: null, maxWidth: '96vw' })
      .afterClosed()
      .subscribe((d) => d && this.router.navigate(['/finance/docs', d.id]));
  }
}
