import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { Perm } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ThDatePipe, addDaysIso, thDateShort, todayIso } from '../../core/util/format';
import { CAL_SOURCES, CalItem, CalendarApi } from '../calendar/calendar.api';

interface Shortcut {
  title: string;
  text: string;
  icon: string;
  link: string;
  perm: string;
}

const SHORTCUTS: Shortcut[] = [
  { title: 'แดชบอร์ดผู้บริหาร', text: 'ยอดขาย ต้นทุน กำไร ลูกหนี้ เจ้าหนี้ โครงการที่ต้องจับตา', icon: 'monitoring', link: '/dashboard', perm: Perm.DASHBOARD_VIEW },
  { title: 'รับแจ้งซ่อม', text: 'บันทึกงานซ่อม ตรวจระยะรับประกัน นัดช่าง', icon: 'home_repair_service', link: '/service/tickets', perm: Perm.SERVICE_WRITE },
  { title: 'ลูกค้า', text: 'ทะเบียนลูกค้า ข้อมูลออกใบกำกับภาษี และผู้ติดต่อ', icon: 'contacts', link: '/customers', perm: Perm.CUSTOMER_READ },
  { title: 'ผู้ใช้งาน', text: 'เพิ่มพนักงาน กำหนดบทบาท รีเซ็ตรหัสผ่าน', icon: 'group', link: '/admin/users', perm: Perm.USER_READ },
  { title: 'บทบาทและสิทธิ์', text: 'กำหนดว่าใครเห็นต้นทุน ใครอนุมัติส่วนลดได้', icon: 'admin_panel_settings', link: '/admin/roles', perm: Perm.ROLE_MANAGE },
  { title: 'ประวัติการใช้งาน', text: 'ดูว่าใครแก้ไขอะไร เมื่อไหร่', icon: 'history', link: '/admin/audit', perm: Perm.AUDIT_READ },
];

@Component({
  selector: 'app-home-page',
  imports: [RouterLink, MatIconModule, ThDatePipe],
  templateUrl: './home.page.html',
  styleUrl: './home.page.scss',
})
export class HomePage implements OnInit {
  readonly auth = inject(AuthService);
  private readonly calendar = inject(CalendarApi);
  private readonly items = signal<CalItem[]>([]);
  readonly week = computed(() => this.items().slice(0, 8));
  readonly more = computed(() => Math.max(0, this.items().length - 8));

  ngOnInit(): void {
    const t = todayIso();
    this.calendar.items(t, addDaysIso(t, 6)).subscribe({ next: (r) => this.items.set(r), error: () => this.items.set([]) });
  }

  day(iso: string): string {
    return iso === todayIso() ? 'วันนี้' : thDateShort(iso);
  }

  color(source: string): string {
    return CAL_SOURCES.find((s) => s.key === source)?.color ?? '#888';
  }

  readonly shortcuts = computed(() => {
    const perms = this.auth.permissions();
    return SHORTCUTS.filter((s) => perms.has(s.perm));
  });
}
