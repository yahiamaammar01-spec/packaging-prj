import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { errorMessage } from '../../core/services/api';
import { Auth } from '../../core/services/auth';
import { CartService } from '../../core/services/cart';
import { ToastService } from '../../core/services/toast';

@Component({
  selector: 'app-register',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe],
  template: `
    <div class="auth-wrap">
      <form class="card card-pad auth wide" [formGroup]="form" (ngSubmit)="submit()">
        <h1>{{ 'auth.register' | t }}</h1>
        <div class="field">
          <span class="label">{{ 'auth.account_type' | t }}</span>
          <div class="types">
            <label class="radio-card" [class.active]="form.value.account_type === 'individual'"><input type="radio" value="individual" formControlName="account_type" /> {{ 'auth.individual' | t }}</label>
            <label class="radio-card" [class.active]="form.value.account_type === 'business'"><input type="radio" value="business" formControlName="account_type" /> {{ 'auth.business' | t }}</label>
          </div>
        </div>
        <div class="form-grid">
          <div class="field"><label for="n">{{ 'auth.full_name' | t }} *</label><input id="n" class="input" formControlName="full_name" autocomplete="name" /></div>
          <div class="field"><label for="ph">{{ 'auth.phone' | t }}</label><input id="ph" class="input" type="tel" formControlName="phone" autocomplete="tel" /></div>
          <div class="field"><label for="e">{{ 'auth.email' | t }} *</label><input id="e" class="input" type="email" formControlName="email" autocomplete="email" /></div>
          <div class="field"><label for="p">{{ 'auth.password' | t }} *</label><input id="p" class="input" type="password" formControlName="password" autocomplete="new-password" />
            <span class="hint">{{ 'auth.password_hint' | t }}</span></div>
        </div>
        @if (form.value.account_type === 'business') {
          <div class="biz" formGroupName="business">
            <strong>{{ 'auth.company_info' | t }}</strong>
            <div class="form-grid">
              <div class="field"><label for="cn">{{ 'checkout.company' | t }} *</label><input id="cn" class="input" formControlName="company_name" autocomplete="organization" /></div>
              <div class="field"><label for="tx">{{ 'checkout.tax_id' | t }}</label><input id="tx" class="input" formControlName="tax_id" /></div>
              <div class="field"><label for="ac">Activité</label><input id="ac" class="input" formControlName="activity" placeholder="Restaurant, grossiste…" /></div>
              <div class="field"><label for="ct">{{ 'checkout.city' | t }}</label><input id="ct" class="input" formControlName="city" /></div>
            </div>
            <span class="small muted">{{ 'auth.business_pending' | t }}</span>
          </div>
        }
        @if (error()) { <div class="alert alert-error small">{{ error() }}</div> }
        <button class="btn btn-lg btn-block" [disabled]="loading()">{{ 'auth.register' | t }}</button>
        <p class="center small muted">{{ 'auth.have_account' | t }} <a routerLink="/connexion" [queryParams]="{ redirect: redirect() }">{{ 'auth.login' | t }}</a></p>
      </form>
    </div>
  `,
  styleUrl: './auth.scss',
})
export class Register {
  readonly redirect = input<string>('');
  readonly type = input<string>('');
  private fb = inject(FormBuilder);
  private auth = inject(Auth);
  private cart = inject(CartService);
  private router = inject(Router);
  private toast = inject(ToastService);
  private i18n = inject(I18n);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly form = this.fb.nonNullable.group({
    account_type: ['individual' as 'individual' | 'business'],
    full_name: ['', [Validators.required, Validators.minLength(2)]],
    phone: [''],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
    business: this.fb.nonNullable.group({ company_name: [''], tax_id: [''], activity: [''], city: [''] }),
  });

  ngOnInit(): void {
    if (this.type() === 'pro') this.form.patchValue({ account_type: 'business' });
  }

  submit(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const v = this.form.getRawValue();
    if (v.account_type === 'business' && v.business.company_name.trim().length < 2) {
      this.error.set(this.i18n.t('auth.company_info') + ' : ' + this.i18n.t('checkout.company'));
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    const payload = {
      email: v.email, password: v.password, full_name: v.full_name, phone: v.phone || null, account_type: v.account_type,
      preferred_language: this.i18n.lang(),
      business: v.account_type === 'business' ? { ...v.business, tax_id: v.business.tax_id || null, contact_person: v.full_name, business_phone: v.phone || null } : null,
    };
    this.auth.register(payload).subscribe({
      next: (r) => {
        this.cart.load().subscribe();
        this.toast.success(this.i18n.t('auth.welcome', { name: r.user.full_name }));
        this.router.navigateByUrl(this.redirect() || '/compte');
      },
      error: (e) => { this.loading.set(false); this.error.set(errorMessage(e)); },
    });
  }
}
