import { HttpClient, HttpParams } from '@angular/common/http';
import { Component, OnDestroy, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { ThDatePipe } from '../core/util/format';
import { confirmAction } from './confirm-dialog';
import { FileService, fileSize } from './files';
import { Notify } from './notify.service';

export interface AttachmentItem {
  id: string;
  fileName: string;
  mime: string;
  category: string;
  sizeBytes: number;
  image: boolean;
  createdAt: string;
}

export const ATTACHMENT_CATEGORIES: Record<string, string> = {
  plan: 'แบบแปลน',
  site_photo: 'รูปหน้างาน',
  deed: 'โฉนด',
  permit: 'ใบอนุญาต',
  contract: 'สัญญา',
  invoice: 'ใบแจ้งหนี้',
  receipt: 'ใบเสร็จ',
  certificate: 'ใบรับรอง',
  drawing: 'แบบก่อสร้าง',
  report: 'รายงาน',
  correspondence: 'หนังสือโต้ตอบ',
  before: 'รูปก่อนแก้ไข',
  after: 'รูปหลังแก้ไข',
  other: 'อื่น ๆ',
};

/** รายการไฟล์แนบของข้อมูลใดๆ + อัปโหลด (ลากวางได้) */
@Component({
  selector: 'app-attachment-panel',
  imports: [FormsModule, MatButtonModule, MatIconModule, MatSelectModule, MatProgressBarModule, ThDatePipe],
  templateUrl: './attachment-panel.html',
  styleUrl: './attachment-panel.scss',
})
export class AttachmentPanel implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly notify = inject(Notify);
  private readonly dialog = inject(MatDialog);
  readonly files = inject(FileService);

  readonly ownerType = input.required<string>();
  readonly ownerId = input.required<string>();
  readonly canWrite = input(false);
  readonly defaultCategory = input('other');
  /** จำกัดชนิดไฟล์ เช่น image/* */
  readonly accept = input('');
  /** แสดงปุ่มถ่ายรูปด้วยกล้องมือถือ */
  readonly camera = input(false);

  readonly items = signal<AttachmentItem[]>([]);
  readonly thumbs = signal<Record<string, string>>({});
  readonly uploading = signal(false);
  readonly dragOver = signal(false);
  readonly images = computed(() => this.items().filter((a) => a.image));
  readonly docs = computed(() => this.items().filter((a) => !a.image));
  readonly categories = Object.entries(ATTACHMENT_CATEGORIES);
  readonly catLabel = ATTACHMENT_CATEGORIES;
  readonly size = fileSize;
  category = 'other';

  constructor() {
    effect(() => {
      const id = this.ownerId();
      const type = this.ownerType();
      this.category = this.defaultCategory();
      if (id && type) this.load();
    });
  }

  url(a: AttachmentItem, download = false): string {
    return `/api/attachments/${a.id}/file${download ? '?download=true' : ''}`;
  }

  load(): void {
    const params = new HttpParams().set('ownerType', this.ownerType()).set('ownerId', this.ownerId());
    this.http.get<AttachmentItem[]>('/api/attachments', { params }).subscribe({
      next: (list) => {
        this.items.set(list);
        list.filter((a) => a.image && !this.thumbs()[a.id]).forEach((a) =>
          this.files.objectUrl(this.url(a)).subscribe((u) => this.thumbs.update((t) => ({ ...t, [a.id]: u }))),
        );
      },
      error: (e) => this.notify.error(e),
    });
  }

  onPick(input: HTMLInputElement): void {
    if (input.files) this.upload(Array.from(input.files));
    input.value = '';
  }

  onDrop(e: DragEvent): void {
    e.preventDefault();
    this.dragOver.set(false);
    if (e.dataTransfer?.files) this.upload(Array.from(e.dataTransfer.files));
  }

  private upload(files: File[]): void {
    if (!files.length) return;
    this.uploading.set(true);
    let pending = files.length;
    for (const f of files) {
      const form = new FormData();
      form.append('ownerType', this.ownerType());
      form.append('ownerId', this.ownerId());
      form.append('category', f.type.startsWith('image/') && this.category === 'other' ? 'site_photo' : this.category);
      form.append('file', f, f.name);
      this.http.post('/api/attachments', form).subscribe({
        error: (e) => this.notify.error(e, `อัปโหลด ${f.name} ไม่สำเร็จ`),
        complete: () => undefined,
      }).add(() => {
        pending--;
        if (pending === 0) {
          this.uploading.set(false);
          this.load();
        }
      });
    }
  }

  remove(a: AttachmentItem): void {
    confirmAction(this.dialog, {
      title: 'ลบไฟล์',
      message: `ลบ "${a.fileName}"`,
      confirmText: 'ลบไฟล์',
      danger: true,
    }).subscribe((ok) => {
      if (!ok) return;
      this.http.delete(`/api/attachments/${a.id}`).subscribe({ next: () => this.load(), error: (e) => this.notify.error(e) });
    });
  }

  ngOnDestroy(): void {
    Object.values(this.thumbs()).forEach((u) => URL.revokeObjectURL(u));
  }
}
