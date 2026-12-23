import { Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

/** แถบเครื่องมือเหนือเอกสาร (ไม่ถูกพิมพ์) */
@Component({
  selector: 'app-print-toolbar',
  imports: [MatButtonModule, MatIconModule],
  templateUrl: './print-toolbar.html',
  styleUrl: './print-toolbar.scss',
})
export class PrintToolbar {
  readonly title = input('');
  readonly printed = output<void>();
  readonly closed = output<void>();

  print(): void {
    this.printed.emit();
    window.print();
  }
}
