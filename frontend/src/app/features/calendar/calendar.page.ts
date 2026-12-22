import { NgTemplateOutlet } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Router } from '@angular/router';
import { errorMessage } from '../../core/api/api-error';
import { addDaysIso, thDateLong, todayIso } from '../../core/util/format';
import { MoneyPipe } from '../../core/util/money';
import { confirmAction } from '../../shared/confirm-dialog';
import { Notify } from '../../shared/notify.service';
import { Options } from '../../shared/options';
import { fromLocalInput, toLocalInput } from '../service/service-dialogs';
import { CAL_SOURCES, CalEvent, CalEventSave, CalItem, CalendarApi, EVENT_KIND } from './calendar.api';

const TH_MONTH = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const DOW = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'];

// ======================================================================= นัดหมาย

@Component({
  selector: 'app-event-dialog',
  imports: [FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MatCheckboxModule],
  templateUrl: './event-dialog.html',
  styleUrl: './event-dialog.scss',
})
export class EventDialog {
  private readonly api = inject(CalendarApi);
  private readonly dialog = inject(MatDialog);
  private readonly ref = inject(MatDialogRef<EventDialog, boolean>);
  readonly projects = toSignal(inject(Options).projects(), { initialValue: [] });
  readonly data = inject<{ event?: CalEvent; date?: string }>(MAT_DIALOG_DATA);
  readonly e = this.data.event ?? null;
  readonly readonly = !!this.e && !this.e.editable;
  readonly kinds = Object.entries(EVENT_KIND);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  m: CalEventSave = {
    title: this.e?.title ?? '',
    kind: this.e?.kind ?? 'meeting',
    startsAt: this.e?.startsAt ?? '',
    endsAt: this.e?.endsAt ?? null,
    allDay: this.e?.allDay ?? false,
    location: this.e?.location ?? null,
    projectId: this.e?.projectId ?? null,
    isPrivate: this.e?.isPrivate ?? false,
    notes: this.e?.notes ?? null,
  };
  start = this.e ? toLocalInput(this.e.startsAt) : `${this.data.date ?? todayIso()}T09:00`;
  end = this.e?.endsAt ? toLocalInput(this.e.endsAt) : `${this.data.date ?? todayIso()}T10:00`;
  day = this.start.slice(0, 10);
  dayEnd = this.end.slice(0, 10);

  save(): void {
    let startsAt: string | null;
    let endsAt: string | null;
    if (this.m.allDay) {
      startsAt = fromLocalInput(`${this.day}T00:00`);
      endsAt = fromLocalInput(`${this.dayEnd || this.day}T23:59`);
    } else {
      startsAt = fromLocalInput(this.start);
      endsAt = fromLocalInput(this.end);
    }
    if (!startsAt) {
      this.error.set('กรุณาระบุวันเวลา');
      return;
    }
    this.busy.set(true);
    this.api.save(this.e?.id ?? null, { ...this.m, startsAt, endsAt, location: this.m.location || null, notes: this.m.notes || null }).subscribe({
      next: () => this.ref.close(true),
      error: (err) => {
        this.busy.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }

  remove(): void {
    confirmAction(this.dialog, { title: 'ลบนัดหมาย', message: `ลบ "${this.e!.title}"?`, confirmText: 'ลบ', danger: true }).subscribe((ok) => {
      if (!ok) return;
      this.api.remove(this.e!.id).subscribe({ next: () => this.ref.close(true), error: (err) => this.error.set(errorMessage(err)) });
    });
  }
}

// ======================================================================= ปฏิทิน

interface Day {
  iso: string;
  num: number;
  inMonth: boolean;
  today: boolean;
  weekend: boolean;
  items: CalItem[];
}

@Component({
  selector: 'app-calendar-page',
  imports: [FormsModule, NgTemplateOutlet, MatButtonModule, MatButtonToggleModule, MatIconModule, MoneyPipe],
  templateUrl: './calendar.page.html',
  styleUrls: ['../../shared/doc.scss', './calendar.page.scss'],
})
export class CalendarPage implements OnInit {
  private readonly api = inject(CalendarApi);
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(Notify);
  private readonly router = inject(Router);
  readonly sources = CAL_SOURCES;
  readonly dow = DOW;
  readonly today = todayIso();
  readonly month = signal(todayIso().slice(0, 7));
  readonly selected = signal(todayIso());
  readonly view = signal<'month' | 'agenda'>(window.innerWidth < 700 ? 'agenda' : 'month');
  readonly items = signal<CalItem[]>([]);
  readonly hidden = signal(new Set<string>());

  readonly visible = computed(() => this.items().filter((i) => !this.hidden().has(i.source)));
  readonly countBy = computed(() => {
    const c: Record<string, number> = {};
    for (const i of this.items()) c[i.source] = (c[i.source] ?? 0) + 1;
    return c;
  });
  readonly title = computed(() => {
    const [y, m] = this.month().split('-').map(Number);
    return `${TH_MONTH[m - 1]} ${y + 543}`;
  });
  private readonly range = computed(() => {
    const first = this.month() + '-01';
    const d = new Date(first + 'T00:00:00');
    const back = (d.getDay() + 6) % 7;
    const start = addDaysIso(first, -back);
    return { start, end: addDaysIso(start, 41) };
  });
  readonly days = computed<Day[]>(() => {
    const { start } = this.range();
    const byDay = new Map<string, CalItem[]>();
    for (const it of this.visible()) {
      const list = byDay.get(it.date) ?? [];
      list.push(it);
      byDay.set(it.date, list);
    }
    return Array.from({ length: 42 }, (_, i) => {
      const iso = addDaysIso(start, i);
      const g = new Date(iso + 'T00:00:00').getDay();
      return { iso, num: Number(iso.slice(8)), inMonth: iso.startsWith(this.month()), today: iso === this.today, weekend: g === 0 || g === 6, items: byDay.get(iso) ?? [] };
    });
  });
  readonly dayItems = computed(() => this.visible().filter((i) => i.date === this.selected()));
  readonly agenda = computed(() => {
    const out: { iso: string; items: CalItem[] }[] = [];
    for (const it of this.visible()) {
      if (!it.date.startsWith(this.month())) continue;
      const last = out[out.length - 1];
      if (last?.iso === it.date) last.items.push(it);
      else out.push({ iso: it.date, items: [it] });
    }
    return out;
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    const { start, end } = this.range();
    this.api.items(start, end).subscribe({ next: (r) => this.items.set(r), error: (e) => this.notify.error(e) });
  }

  shift(n: number): void {
    const [y, m] = this.month().split('-').map(Number);
    const d = new Date(y, m - 1 + n, 1);
    this.month.set(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    this.selected.set(this.month() === this.today.slice(0, 7) ? this.today : this.month() + '-01');
    this.load();
  }

  goToday(): void {
    this.month.set(this.today.slice(0, 7));
    this.selected.set(this.today);
    this.load();
  }

  toggle(key: string): void {
    const s = new Set(this.hidden());
    if (s.has(key)) s.delete(key);
    else s.add(key);
    this.hidden.set(s);
  }

  color(source: string): string {
    return CAL_SOURCES.find((s) => s.key === source)?.color ?? '#888';
  }

  srcLabel(source: string): string {
    return CAL_SOURCES.find((s) => s.key === source)?.label ?? '';
  }

  time(iso: string): string {
    const d = new Date(iso);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  long(iso: string): string {
    return thDateLong(iso);
  }

  openItem(it: CalItem): void {
    if (it.source === 'event') {
      this.api.event(it.id.slice(3)).subscribe({
        next: (e) =>
          this.dialog
            .open(EventDialog, { data: { event: e }, maxWidth: '96vw' })
            .afterClosed()
            .subscribe((r) => r && this.load()),
        error: (e) => this.notify.error(e),
      });
    } else if (it.link) {
      this.router.navigateByUrl(it.link);
    }
  }

  newEvent(date: string): void {
    this.dialog
      .open(EventDialog, { data: { date }, maxWidth: '96vw' })
      .afterClosed()
      .subscribe((r) => r && this.load());
  }
}
