import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { of } from 'rxjs';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { Address } from '../../core/models/api.models';
import { errorMessage } from '../../core/services/api';
import { Auth } from '../../core/services/auth';
import { CartService } from '../../core/services/cart';
import { Shop } from '../../core/services/shop';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { Icon } from '../../shared/components/icon';
import { CartTotals } from '../cart/cart-totals';

@Component({
  selector: 'app-checkout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe, MoneyPipe, Icon, CartTotals],
  templateUrl: './checkout.html',
  styles: `
    .layout { display: grid; grid-template-columns: 1fr 380px; gap: 24px; align-items: start; }
    section.card { margin-bottom: 18px; }
    h2 { font-size: 1.15rem; display: flex; align-items: center; gap: 10px; }
    .step { width: 28px; height: 28px; border-radius: 50%; background: var(--brand-600); color: #fff; display: inline-grid; place-items: center; font-size: .85rem; }
    .methods { display: grid; gap: 10px; }
    .summary { position: sticky; top: calc(var(--header-h) + 100px); display: flex; flex-direction: column; gap: 14px; }
    .mini { display: flex; justify-content: space-between; gap: 10px; font-size: .88rem; padding: 6px 0; border-bottom: 1px solid var(--ink-100); }
    .addr-list { display: grid; gap: 10px; margin-bottom: 14px; }
    @media (max-width: 900px) { .layout { grid-template-columns: 1fr; } .summary { position: static; } }
  `,
})
export class Checkout {
  private fb = inject(FormBuilder);
  private router = inject(Router);
  readonly auth = inject(Auth);
  readonly cart = inject(CartService);
  readonly shop = inject(Shop);
  private i18n = inject(I18n);

  readonly methods = toSignal(this.shop.shippingMethods(), { initialValue: [] });
  readonly addresses = toSignal(this.auth.isLoggedIn() ? this.shop.addresses() : of([] as Address[]), { initialValue: [] as Address[] });
  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);
  readonly addressMode = signal<'saved' | 'new'>('new');
  readonly selectedAddress = signal<number | null>(null);

  readonly form = this.fb.nonNullable.group({
    customer_name: ['', [Validators.required, Validators.minLength(2)]],
    email: ['', [Validators.required, Validators.email]],
    phone: ['', [Validators.required, Validators.minLength(6)]],
    company_name: [''],
    tax_id: [''],
    address_line1: [''],
    address_line2: [''],
    city: [''],
    governorate: [''],
    postal_code: [''],
    notes: [''],
    shipping_method_id: [0, [Validators.required, Validators.min(1)]],
    save_address: [true],
  });

  constructor() {
    const u = this.auth.user();
    if (u) {
      const bp = u.business_profile;
      this.form.patchValue({ customer_name: u.full_name, email: u.email, phone: u.phone ?? '', company_name: bp?.company_name ?? '', tax_id: bp?.tax_id ?? '' });
      this.shop.addresses().subscribe((list) => {
        const def = list.find((a) => a.is_default) ?? list[0];
        if (def) { this.addressMode.set('saved'); this.selectedAddress.set(def.id!); }
      });
    }
    this.shop.shippingMethods().subscribe((m) => {
      if (m.length && !this.form.value.shipping_method_id) this.selectShipping(m[0].id);
    });
    this.cart.load().subscribe();
  }

  selectShipping(id: number): void {
    this.form.patchValue({ shipping_method_id: id });
    this.cart.load(id).subscribe();
  }

  submit(): void {
    this.error.set(null);
    const v = this.form.getRawValue();
    const usingSaved = this.addressMode() === 'saved' && this.selectedAddress();
    if (!usingSaved && (!v.address_line1.trim() || !v.city.trim())) {
      this.error.set(this.i18n.t('checkout.address_required'));
      this.form.controls.address_line1.markAsTouched();
      this.form.controls.city.markAsTouched();
      return;
    }
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.submitting.set(true);
    const payload = {
      ...v,
      address_id: usingSaved ? this.selectedAddress() : null,
      save_address: this.auth.isLoggedIn() && !usingSaved && v.save_address,
      payment_method: 'cash_on_delivery',
    };
    this.cart.checkout(payload).subscribe({
      next: (o) => this.router.navigate(['/commande/confirmation', o.reference], { state: { order: o } }),
      error: (e) => { this.submitting.set(false); this.error.set(errorMessage(e)); },
    });
  }
}
