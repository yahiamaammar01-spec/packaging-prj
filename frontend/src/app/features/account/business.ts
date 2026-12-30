import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { errorMessage } from '../../core/services/api';
import { Auth } from '../../core/services/auth';
import { Shop } from '../../core/services/shop';
import { ToastService } from '../../core/services/toast';

@Component({
  selector: 'app-business',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, TranslatePipe],
  template: `
    <form class="card card-pad stack" [formGroup]="form" (ngSubmit)="save()">
      <h2>{{ 'account.business' | t }}</h2>
      @let bp = auth.user()?.business_profile;
      @if (!bp) { <p class="muted">{{ 'account.become_business' | t }}</p> }
      @else if (bp.status === 'pending') { <div class="alert alert-warning">{{ 'account.pending_approval' | t }}</div> }
      @else if (bp.status === 'approved') { <div class="alert alert-success">{{ 'account.approved' | t }}</div> }
      @else { <div class="alert alert-error">{{ 'account.rejected' | t }}</div> }
      <div class="form-grid">
        <div class="field"><label for="cn">{{ 'checkout.company' | t }} *</label><input id="cn" class="input" formControlName="company_name" /></div>
        <div class="field"><label for="tx">{{ 'checkout.tax_id' | t }}</label><input id="tx" class="input" formControlName="tax_id" /></div>
        <div class="field"><label for="cp">Contact</label><input id="cp" class="input" formControlName="contact_person" /></div>
        <div class="field"><label for="ac">Activité</label><input id="ac" class="input" formControlName="activity" /></div>
        <div class="field"><label for="bp">{{ 'checkout.phone' | t }}</label><input id="bp" class="input" formControlName="business_phone" /></div>
        <div class="field"><label for="be">{{ 'checkout.email' | t }}</label><input id="be" type="email" class="input" formControlName="business_email" /></div>
        <div class="field full"><label for="ad">{{ 'checkout.address' | t }}</label><input id="ad" class="input" formControlName="address" /></div>
        <div class="field"><label for="ci">{{ 'checkout.city' | t }}</label><input id="ci" class="input" formControlName="city" /></div>
      </div>
      <div><button class="btn">{{ 'account.save' | t }}</button></div>
    </form>
  `,
})
export class Business {
  readonly auth = inject(Auth);
  private shop = inject(Shop);
  private toast = inject(ToastService);
  private i18n = inject(I18n);
  private fb = inject(FormBuilder);
  readonly form = this.fb.nonNullable.group({
    company_name: ['', [Validators.required, Validators.minLength(2)]], tax_id: [''], contact_person: [''], activity: [''],
    business_phone: [''], business_email: ['', Validators.email], address: [''], city: [''],
  });

  constructor() {
    const bp = this.auth.user()?.business_profile;
    if (bp) {
      const v = Object.fromEntries(Object.keys(this.form.controls).map((k) => [k, (bp as unknown as Record<string, string | null>)[k] ?? '']));
      this.form.patchValue(v);
    }
  }
  save(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const payload = Object.fromEntries(Object.entries(this.form.getRawValue()).map(([k, v]) => [k, v === '' ? null : v]));
    this.shop.saveBusinessProfile(payload).subscribe({
      next: () => { this.auth.refresh(); this.toast.success(this.i18n.t('account.saved')); },
      error: (e) => this.toast.error(errorMessage(e)),
    });
  }
}
