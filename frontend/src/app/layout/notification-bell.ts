import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { MatBadgeModule } from '@angular/material/badge';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { Router } from '@angular/router';
import { ThDatePipe } from '../core/util/format';

interface Notification {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

/** กระดิ่งแจ้งเตือน: ตรวจทุก 1 นาที */
@Component({
  selector: 'app-notification-bell',
  imports: [MatButtonModule, MatIconModule, MatMenuModule, MatBadgeModule, ThDatePipe],
  templateUrl: './notification-bell.html',
  styleUrl: './notification-bell.scss',
})
export class NotificationBell implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  readonly unread = signal(0);
  readonly items = signal<Notification[]>([]);

  constructor() {
    const t = setInterval(() => this.loadCount(), 60_000);
    inject(DestroyRef).onDestroy(() => clearInterval(t));
  }

  ngOnInit(): void {
    this.loadCount();
  }

  loadCount(): void {
    if (document.hidden) return;
    this.http.get<{ unread: number }>('/api/notifications/count').subscribe({ next: (r) => this.unread.set(r.unread), error: () => undefined });
  }

  loadList(): void {
    this.http.get<Notification[]>('/api/notifications', { params: { limit: 15 } }).subscribe((r) => this.items.set(r));
  }

  open(n: Notification): void {
    if (!n.readAt) {
      this.http.post(`/api/notifications/${n.id}/read`, {}).subscribe(() => this.loadCount());
    }
    if (n.link) this.router.navigateByUrl(n.link);
  }

  readAll(): void {
    this.http.post('/api/notifications/read-all', {}).subscribe(() => {
      this.unread.set(0);
      this.loadList();
    });
  }
}
