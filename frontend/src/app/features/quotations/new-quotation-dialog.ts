import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Router } from '@angular/router';
import { errorMessage } from '../../core/api/api-error';
import { MoneyPipe } from '../../core/util/money';
import { CustomerPicker } from '../../shared/lookups';
import { BoqApi, BoqSummary } from '../boq/boq.api';
import { LeadRow, LeadsApi } from '../leads/leads.api';
import { QuotationsApi } from './quotations.api';

/** สร้างใบเสนอราคา: เลือกลูกค้า → (ถ้ามี) ลีด → (ถ้ามี) BOQ และรูปแบบรายการ */
@Component({
  selector: 'app-new-quotation-dialog',
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule, CustomerPicker, MoneyPipe],
  templateUrl: './new-quotation-dialog.html',
  styleUrl: './new-quotation-dialog.scss',
})
export class NewQuotationDialog {
  readonly data = inject(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<NewQuotationDialog>);
  private readonly leadsApi = inject(LeadsApi);
  private readonly boqApi = inject(BoqApi);
  private readonly api = inject(QuotationsApi);
  private readonly router = inject(Router);
  readonly leads = signal<LeadRow[]>([]);
  readonly boqs = signal<BoqSummary[]>([]);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  customerId: string | null = null;
  leadId: string | null = null;
  boqId: string | null = null;
  mode: 'detailed' | 'summary' = 'detailed';

  onCustomer(id: string): void {
    this.customerId = id;
    this.leadId = null;
    this.boqId = null;
    this.leadsApi.list({ customerId: id, page: 0, size: 100 }).subscribe((r) => this.leads.set(r.items));
  }

  onLead(): void {
    this.boqId = null;
    this.boqs.set([]);
    if (this.leadId) this.boqApi.listForLead(this.leadId).subscribe((b) => this.boqs.set(b));
  }

  create(): void {
    if (!this.customerId) return;
    this.busy.set(true);
    const lead = this.leads().find((l) => l.id === this.leadId);
    this.api
      .create({ customerId: this.customerId, leadId: this.leadId, boqId: this.boqId, mode: this.boqId ? this.mode : 'manual', title: lead?.title ?? null })
      .subscribe({
        next: (q) => {
          this.ref.close();
          this.router.navigate(['/quotations', q.id]);
        },
        error: (e) => {
          this.busy.set(false);
          this.error.set(errorMessage(e));
        },
      });
  }
}
