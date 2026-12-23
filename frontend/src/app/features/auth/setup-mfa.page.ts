import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { AuthFrame } from './auth-frame';
import { MfaSetupFlow } from './mfa-setup-flow';

/** บทบาทที่บังคับ 2FA (owner/admin) ต้องตั้งค่าก่อนใช้งาน */
@Component({
  selector: 'app-setup-mfa-page',
  imports: [AuthFrame, MfaSetupFlow, MatButtonModule],
  templateUrl: './setup-mfa.page.html',
})
export class SetupMfaPage {
  readonly auth = inject(AuthService);
  readonly router = inject(Router);
}
