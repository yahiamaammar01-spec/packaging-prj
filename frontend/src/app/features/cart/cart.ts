import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subject, debounceTime, groupBy, mergeMap } from 'rxjs';
import { TranslatePipe } from '../../core/i18n/i18n';
import { errorMessage } from '../../core/services/api';
import { CartService } from '../../core/services/cart';
import { ToastService } from '../../core/services/toast';
import { Icon } from '../../shared/components/icon';
import { QtyStepper } from '../../shared/components/qty-stepper';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { CartTotals } from './cart-totals';

@Component({
  selector: 'app-cart-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, MoneyPipe, Icon, QtyStepper, CartTotals],
  template: `
    <div class="container">
      <div class="page-head"><h1>{{ 'cart.title' | t }}</h1></div>
      @if (cart.cart(); as c) {
        @if (!c.items.length) {
          <div class="card card-pad empty">
            <app-icon [name]="'cart'" [size]="44" />
            <p>{{ 'cart.empty' | t }}</p>
            <a class="btn" routerLink="/catalogue">{{ 'nav.catalog' | t }}</a>
          </div>
        } @else {
          <div class="layout">
            <div class="card lines">
              @for (l of c.items; track l.id) {
                <div class="line" [class.err]="l.error">
                  <a class="thumb" [routerLink]="['/produit', l.product_slug]">
                    @if (l.image_url) { <img [src]="l.image_url" [alt]="l.product_name" /> } @else { <app-icon [name]="'box'" [size]="30" /> }
                  </a>
                  <div class="desc">
                    <a [routerLink]="['/produit', l.product_slug]" class="name">{{ l.product_name }}</a>
                    <div class="muted small">{{ 'product.sku' | t }} {{ l.sku }}@if (l.variant_name) { · {{ l.variant_name }} }</div>
                    <div class="small">{{ l.quantity }} × {{ l.unit_label }}@if (l.units_per > 1) { <span class="muted"> ({{ l.base_quantity }} u.)</span> }
                      · {{ 'cart.unit_price' | t }} <strong>{{ l.unit_price | money }}</strong>
                      @if (l.unit_price < l.reference_unit_price) { <span class="price-old">{{ l.reference_unit_price | money }}</span> }</div>
                    @if (l.next_tier && !l.error) { <div class="tier-hint small">{{ 'product.next_tier' | t: { n: l.next_tier.missing_base_units, unit: 'u.', price: (l.next_tier.unit_price | money) } }}</div> }
                    @if (l.error) { <div class="alert alert-error small">{{ l.error }}</div> }
                  </div>
                  <div class="qty"><app-qty-stepper [small]="true" [value]="l.quantity" (valueChange)="changeQty(l.id, $event)" /></div>
                  <div class="total price">{{ l.line_total | money }}</div>
                  <button class="icon-btn" (click)="remove(l.id)" [attr.aria-label]="'cart.remove' | t"><app-icon [name]="'trash'" [size]="18" /></button>
                </div>
              }
            </div>
            <aside class="card card-pad summary">
              <h3>{{ 'checkout.summary' | t }}</h3>
              <app-cart-totals [totals]="c.totals" />
              @if (!c.valid) { <div class="alert alert-warning small">{{ 'cart.invalid' | t }}</div> }
              <a class="btn btn-lg btn-block" routerLink="/commande" [class.disabled]="!c.valid" [attr.aria-disabled]="!c.valid">{{ 'cart.checkout' | t }}</a>
              <a class="btn btn-ghost btn-block" routerLink="/catalogue">{{ 'cart.continue' | t }}</a>
            </aside>
          </div>
        }
      } @else { <div class="spinner"></div> }
    </div>
  `,
  styles: `
    .layout { display: grid; grid-template-columns: 1fr 360px; gap: 24px; align-items: start; }
    .lines { padding: 6px 18px; }
    .line { display: grid; grid-template-columns: 76px 1fr auto 120px 40px; gap: 16px; align-items: center; padding: 16px 0; border-bottom: 1px solid var(--ink-100); }
    .line:last-child { border-bottom: 0; }
    .thumb { width: 76px; height: 76px; border-radius: var(--radius); background: var(--paper); display: grid; place-items: center; overflow: hidden; color: var(--brand-300); img { width: 100%; height: 100%; object-fit: cover; } }
    .name { font-weight: 700; color: var(--ink-900); }
    .desc { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
    .total { text-align: end; }
    .tier-hint { color: var(--copper-700); }
    .summary { position: sticky; top: calc(var(--header-h) + 100px); display: flex; flex-direction: column; gap: 12px; }
    .disabled { pointer-events: none; opacity: .5; }
    .empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 56px; color: var(--ink-500); }
    @media (max-width: 900px) {
      .layout { grid-template-columns: 1fr; }
      .line { grid-template-columns: 64px 1fr 40px; } .thumb { width: 64px; height: 64px; }
      .qty { grid-column: 2; } .total { grid-column: 2 / 4; text-align: start; }
      .summary { position: static; }
    }
  `,
})
export class CartPage {
  readonly cart = inject(CartService);
  private toast = inject(ToastService);
  private qty$ = new Subject<{ id: number; q: number }>();
  readonly busy = signal(false);

  constructor() {
    this.cart.load().subscribe();
    this.qty$
      .pipe(groupBy((x) => x.id), mergeMap((g) => g.pipe(debounceTime(350))))
      .subscribe(({ id, q }) =>
        this.cart.update(id, q).subscribe({ error: (e) => { this.toast.error(errorMessage(e)); this.cart.load().subscribe(); } }),
      );
  }

  changeQty(id: number, q: number): void {
    this.qty$.next({ id, q });
  }
  remove(id: number): void {
    this.cart.remove(id).subscribe();
  }
}
