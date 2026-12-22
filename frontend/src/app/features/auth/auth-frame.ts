import { Component, input } from '@angular/core';

/**
 * กรอบหน้าก่อน login: ซ้ายเป็นแผ่นพิมพ์เขียวพร้อมเส้นบอกระยะ ขวาเป็นฟอร์ม
 */
@Component({
  selector: 'app-auth-frame',
  templateUrl: './auth-frame.html',
  styleUrl: './auth-frame.scss',
})
export class AuthFrame {
  readonly heading = input.required<string>();
  readonly subheading = input<string>();
}
