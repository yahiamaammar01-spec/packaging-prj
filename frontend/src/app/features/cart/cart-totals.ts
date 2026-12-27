import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Totals } from '../../core/models/api.models';
import { TranslatePipe } from '../../core/i18n/i18n';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

@Component({
  selector: 'app-cart-totals',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, MoneyPipe],
  template: `
    @let t = totals();
    <dl class="totals">
      <dt>{{ 'cart.subtotal' | t }}</dt><dd>{{ t.subtotal | money }}</dd>
      @if (t.savings > 0) { <dt class="save">{{ 'cart.savings' | t }}</dt><dd class="save">−{{ t.savings | money }}</dd> }
      <dt>{{ 'cart.shipping' | t }}</dt>
      <dd>@if (t.shipping_fee === null) { <span class="muted small">{{ 'cart.computed_at_checkout' | t }}</span> } @else if (t.shipping_fee === 0) { {{ 'checkout.free' | t }} } @else { {{ t.shipping_fee | money }} }</dd>
      @if (t.tax_rate > 0 && !t.prices_include_tax) { <dt>{{ 'cart.tax' | t: { rate: t.tax_rate } }}</dt><dd>{{ t.tax_total | money }}</dd> }
      <dt class="grand">{{ 'cart.total' | t }}</dt><dd class="grand">{{ t.total | money }}</dd>
      @if (t.tax_rate > 0 && t.prices_include_tax) { <dt class="muted small">{{ 'cart.tax_included' | t: { rate: t.tax_rate } }}</dt><dd class="muted small">{{ t.tax_total | money }}</dd> }
    </dl>
  `,
  styles: `
    .totals { display: grid; grid-template-columns: 1fr auto; gap: 8px 12px; margin: 0; font-size: .92rem; }
    dd { margin: 0; text-align: end; font-variant-numeric: tabular-nums; font-weight: 600; }
    .save { color: var(--brand-700); }
    .grand { font: 800 1.2rem var(--font-display); padding-top: 10px; border-top: 1px solid var(--ink-200); }
  `,
})
export class CartTotals {
  readonly totals = input.required<Totals>();
}
