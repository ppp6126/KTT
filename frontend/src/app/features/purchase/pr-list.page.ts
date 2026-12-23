import { Component, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';
import { Subject, debounceTime } from 'rxjs';
import { Perm } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ThDatePipe } from '../../core/util/format';
import { MoneyPipe } from '../../core/util/money';
import { Notify } from '../../shared/notify.service';
import { PO_STATUS, PR_STATUS, PoRow, PrRow, PurchaseApi } from './purchase.api';

/** หน้ารวมจัดซื้อ: ใบขอซื้อ และใบสั่งซื้อ */
@Component({
  selector: 'app-purchase-page',
  imports: [FormsModule, RouterLink, MatButtonModule, MatButtonToggleModule, MatIconModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatPaginatorModule, ThDatePipe, MoneyPipe],
  templateUrl: './pr-list.page.html',
  styleUrl: '../../shared/doc.scss',
})
export class PurchasePage implements OnInit {
  private readonly api = inject(PurchaseApi);
  private readonly notify = inject(Notify);
  readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  readonly canRequest = this.auth.can(Perm.PURCHASE_REQUEST) || this.auth.can(Perm.PURCHASE_WRITE);
  readonly canWrite = this.auth.can(Perm.PURCHASE_WRITE);
  readonly canReadPo = this.auth.can(Perm.PURCHASE_READ);
  readonly prs_ = PR_STATUS;
  readonly pos_ = PO_STATUS;
  readonly prStatuses = Object.entries(PR_STATUS);
  readonly poStatuses = Object.entries(PO_STATUS);
  readonly prs = signal<PrRow[]>([]);
  readonly pos = signal<PoRow[]>([]);
  readonly total = signal(0);
  readonly search$ = new Subject<void>();
  view: 'pr' | 'po' = 'pr';
  q = '';
  status = '';
  page = 0;
  size = 20;

  constructor() {
    this.search$.pipe(debounceTime(300), takeUntilDestroyed()).subscribe(() => {
      this.page = 0;
      this.load();
    });
  }

  ngOnInit(): void {
    if (this.canReadPo && history.state?.view === 'po') this.view = 'po';
    this.load();
  }

  load(): void {
    const f = { q: this.q.trim(), status: this.status, page: this.page, size: this.size };
    if (this.view === 'pr') {
      this.api.prs(f).subscribe({ next: (r) => (this.prs.set(r.items), this.total.set(r.total)), error: (e) => this.notify.error(e) });
    } else {
      this.api.pos(f).subscribe({ next: (r) => (this.pos.set(r.items), this.total.set(r.total)), error: (e) => this.notify.error(e) });
    }
  }

  onPage(e: PageEvent): void {
    this.page = e.pageIndex;
    this.size = e.pageSize;
    this.load();
  }
}
