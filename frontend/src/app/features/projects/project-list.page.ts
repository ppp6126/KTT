import { Component, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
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
import { CanDirective } from '../../shared/can.directive';
import { Notify } from '../../shared/notify.service';
import { ProgressBar } from './progress-bar';
import { ProjectDialog } from './project-dialog';
import { PROJECT_STATUS, ProjectRow, ProjectsApi } from './projects.api';

@Component({
  selector: 'app-project-list-page',
  imports: [FormsModule, RouterLink, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatPaginatorModule, ThDatePipe, MoneyPipe, CanDirective, ProgressBar],
  templateUrl: './project-list.page.html',
  styleUrl: './project-list.page.scss',
})
export class ProjectListPage implements OnInit {
  private readonly api = inject(ProjectsApi);
  private readonly notify = inject(Notify);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  readonly auth = inject(AuthService);
  readonly Perm = Perm;
  readonly status_ = PROJECT_STATUS;
  readonly statuses = Object.entries(PROJECT_STATUS);
  readonly rows = signal<ProjectRow[]>([]);
  readonly total = signal(0);
  readonly search$ = new Subject<void>();
  q = '';
  status = 'open';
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
  }

  load(): void {
    this.api.list({ q: this.q.trim(), status: this.status, page: this.page, size: this.size }).subscribe({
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

  open(r: ProjectRow): void {
    this.router.navigate(['/projects', r.id]);
  }

  create(): void {
    this.dialog
      .open(ProjectDialog, { data: null })
      .afterClosed()
      .subscribe((p) => p && this.router.navigate(['/projects', p.id]));
  }
}
