import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { MoneyPipe } from '../../core/util/money';
import { Notify } from '../../shared/notify.service';
import { ApApi, CostRow } from '../ap/ap.api';
import { PROJECT_STATUS } from '../projects/projects.api';
import { ProjectCostView } from './project-cost';

/** สรุปต้นทุนทุกโครงการ: งบเทียบจริง และอัตรากำไรคาดการณ์ */
@Component({
  selector: 'app-cost-page',
  imports: [MatButtonModule, MatIconModule, MoneyPipe],
  templateUrl: './cost.page.html',
  styleUrl: '../../shared/doc.scss',
})
export class CostPage implements OnInit {
  private readonly api = inject(ApApi);
  private readonly notify = inject(Notify);
  private readonly router = inject(Router);
  readonly rows = signal<CostRow[]>([]);
  readonly status = PROJECT_STATUS as Record<string, { label: string } | undefined>;
  readonly sum = computed(() =>
    this.rows().reduce(
      (s, r) => ({ revenue: s.revenue + r.revenue, budget: s.budget + r.budget, actual: s.actual + r.actualCost, committed: s.committed + r.committed }),
      { revenue: 0, budget: 0, actual: 0, committed: 0 },
    ),
  );

  ngOnInit(): void {
    this.api.costSummary().subscribe({ next: (r) => this.rows.set(r), error: (e) => this.notify.error(e) });
  }

  open(r: CostRow): void {
    this.router.navigate(['/reports/cost', r.projectId]);
  }
}

@Component({
  selector: 'app-cost-detail-page',
  imports: [RouterLink, MatIconModule, ProjectCostView],
  templateUrl: './cost-detail-page.html',
  styleUrl: '../../shared/doc.scss',
})
export class CostDetailPage implements OnInit {
  private readonly api = inject(ApApi);
  readonly id = input.required<string>();
  readonly name = signal('');

  ngOnInit(): void {
    this.api.projectCost(this.id()).subscribe((c) => this.name.set(`${c.code} ${c.name}`));
  }
}
