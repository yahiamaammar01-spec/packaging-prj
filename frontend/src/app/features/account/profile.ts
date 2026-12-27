import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { I18n, LANGS, TranslatePipe } from '../../core/i18n/i18n';
import { Lang } from '../../core/i18n/dictionaries';
import { errorMessage } from '../../core/services/api';
import { Auth } from '../../core/services/auth';
import { Shop } from '../../core/services/shop';
import { ToastService } from '../../core/services/toast';

@Component({
  selector: 'app-profile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, TranslatePipe],
  template: `
    <div class="stack">
      <form class="card card-pad stack" [formGroup]="form" (ngSubmit)="save()">
        <h2>{{ 'account.profile' | t }}</h2>
        <div class="form-grid">
          <div class="field"><label for="n">{{ 'auth.full_name' | t }}</label><input id="n" class="input" formControlName="full_name" /></div>
          <div class="field"><label for="p">{{ 'auth.phone' | t }}</label><input id="p" class="input" formControlName="phone" /></div>
          <div class="field"><label for="l">Langue / اللغة / Language</label>
            <select id="l" class="select" formControlName="preferred_language">@for (l of langs; track l.code) { <option [value]="l.code">{{ l.label }}</option> }</select></div>
        </div>
        <div><button class="btn">{{ 'account.save' | t }}</button></div>
      </form>
      <form class="card card-pad stack" [formGroup]="pw" (ngSubmit)="changePassword()">
        <h2>{{ 'account.change_password' | t }}</h2>
        <div class="form-grid">
          <div class="field"><label for="c">{{ 'account.current_password' | t }}</label><input id="c" type="password" class="input" formControlName="current" autocomplete="current-password" /></div>
          <div class="field"><label for="nw">{{ 'account.new_password' | t }}</label><input id="nw" type="password" class="input" formControlName="next" autocomplete="new-password" /><span class="hint">{{ 'auth.password_hint' | t }}</span></div>
        </div>
        @if (pwError()) { <div class="alert alert-error small">{{ pwError() }}</div> }
        <div><button class="btn btn-outline">{{ 'account.change_password' | t }}</button></div>
      </form>
    </div>
  `,
})
export class Profile {
  private fb = inject(FormBuilder);
  private auth = inject(Auth);
  private shop = inject(Shop);
  private toast = inject(ToastService);
  private i18n = inject(I18n);
  readonly langs = LANGS;
  readonly pwError = signal<string | null>(null);
  readonly form = this.fb.nonNullable.group({
    full_name: [this.auth.user()?.full_name ?? '', [Validators.required, Validators.minLength(2)]],
    phone: [this.auth.user()?.phone ?? ''],
    preferred_language: [this.auth.user()?.preferred_language ?? 'fr'],
  });
  readonly pw = this.fb.nonNullable.group({ current: ['', Validators.required], next: ['', [Validators.required, Validators.minLength(8)]] });

  save(): void {
    if (this.form.invalid) return;
    this.shop.updateProfile(this.form.getRawValue()).subscribe({
      next: () => { this.auth.refresh(); this.i18n.set(this.form.getRawValue().preferred_language as Lang); this.toast.success(this.i18n.t('account.saved')); },
      error: (e) => this.toast.error(errorMessage(e)),
    });
  }
  changePassword(): void {
    if (this.pw.invalid) { this.pw.markAllAsTouched(); return; }
    this.pwError.set(null);
    const { current, next } = this.pw.getRawValue();
    this.shop.changePassword(current, next).subscribe({
      next: () => { this.pw.reset(); this.toast.success(this.i18n.t('account.saved')); },
      error: (e) => this.pwError.set(errorMessage(e)),
    });
  }
}
