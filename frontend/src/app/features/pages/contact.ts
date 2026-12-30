import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslatePipe } from '../../core/i18n/i18n';
import { errorMessage } from '../../core/services/api';
import { Auth } from '../../core/services/auth';
import { Shop } from '../../core/services/shop';
import { Icon } from '../../shared/components/icon';

@Component({
  selector: 'app-contact',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, TranslatePipe, Icon],
  template: `
    <div class="container">
      <div class="page-head"><h1>{{ 'contact.title' | t }}</h1><p class="muted">{{ 'home.contact.text' | t }}</p></div>
      <div class="layout">
        <aside class="card card-pad info">
          @let s = shop.settings();
          @if (s?.contact_phone) { <a [href]="'tel:' + s!.contact_phone"><app-icon [name]="'phone'" /> {{ s!.contact_phone }}</a> }
          @if (s?.contact_whatsapp) { <a [href]="'https://wa.me/' + s!.contact_whatsapp.replace('+', '').replaceAll(' ', '')" target="_blank" rel="noopener"><app-icon [name]="'message'" /> WhatsApp</a> }
          @if (s?.contact_email) { <a [href]="'mailto:' + s!.contact_email"><app-icon [name]="'mail'" /> {{ s!.contact_email }}</a> }
          @if (s?.contact_address) { <span><app-icon [name]="'pin'" /> {{ s!.contact_address }}</span> }
          @if (s?.opening_hours) { <span><app-icon [name]="'clock'" /> {{ s!.opening_hours }}</span> }
        </aside>
        @if (sent()) {
          <div class="card card-pad"><div class="alert alert-success">{{ 'contact.sent' | t }}</div></div>
        } @else {
          <form class="card card-pad stack" [formGroup]="form" (ngSubmit)="submit()">
            <div class="form-grid">
              <div class="field"><label for="n">{{ 'checkout.name' | t }} *</label><input id="n" class="input" formControlName="name" /></div>
              <div class="field"><label for="c">{{ 'checkout.company' | t }}</label><input id="c" class="input" formControlName="company_name" /></div>
              <div class="field"><label for="e">{{ 'checkout.email' | t }} *</label><input id="e" type="email" class="input" formControlName="email" /></div>
              <div class="field"><label for="p">{{ 'checkout.phone' | t }}</label><input id="p" class="input" formControlName="phone" /></div>
              <div class="field full"><label for="s">{{ 'contact.subject' | t }} *</label><input id="s" class="input" formControlName="subject" /></div>
              <div class="field full"><label for="m">{{ 'contact.message' | t }} *</label><textarea id="m" class="textarea" rows="6" formControlName="message"></textarea></div>
            </div>
            @if (error()) { <div class="alert alert-error small">{{ error() }}</div> }
            <div><button class="btn" [disabled]="busy()"><app-icon [name]="'mail'" /> {{ 'contact.send' | t }}</button></div>
          </form>
        }
      </div>
    </div>
  `,
  styles: `
    .layout { display: grid; grid-template-columns: 320px 1fr; gap: 24px; align-items: start; }
    .info { display: flex; flex-direction: column; gap: 14px; a, span { display: flex; gap: 10px; align-items: center; color: var(--ink-800); } app-icon { color: var(--brand-600); } }
    @media (max-width: 900px) { .layout { grid-template-columns: 1fr; } }
  `,
})
export class Contact {
  readonly shop = inject(Shop);
  private auth = inject(Auth);
  private fb = inject(FormBuilder);
  readonly sent = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly form = this.fb.nonNullable.group({
    name: [this.auth.user()?.full_name ?? '', [Validators.required, Validators.minLength(2)]],
    company_name: [this.auth.user()?.business_profile?.company_name ?? ''],
    email: [this.auth.user()?.email ?? '', [Validators.required, Validators.email]],
    phone: [this.auth.user()?.phone ?? ''],
    subject: ['', [Validators.required, Validators.minLength(2)]],
    message: ['', [Validators.required, Validators.minLength(5)]],
  });

  submit(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.busy.set(true);
    const v = Object.fromEntries(Object.entries(this.form.getRawValue()).map(([k, val]) => [k, val === '' ? null : val]));
    this.shop.contact(v).subscribe({
      next: () => { this.sent.set(true); this.busy.set(false); },
      error: (e) => { this.error.set(errorMessage(e)); this.busy.set(false); },
    });
  }
}
