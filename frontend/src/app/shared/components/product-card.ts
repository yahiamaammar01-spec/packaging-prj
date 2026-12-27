import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ProductListItem } from '../../core/models/api.models';
import { TranslatePipe } from '../../core/i18n/i18n';
import { MoneyPipe } from '../pipes/money.pipe';
import { Icon } from './icon';

@Component({
  selector: 'app-product-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, MoneyPipe, Icon],
  template: `
    @let p = product();
    <a class="card-link" [routerLink]="['/produit', p.slug]">
      <div class="media">
        @if (p.primary_image) {
          <img [src]="p.primary_image.url" [alt]="p.primary_image.alt_text || p.name" loading="lazy" />
        } @else {
          <div class="placeholder"><app-icon [name]="'box'" [size]="48" /></div>
        }
        <div class="badges">
          @if (promo()) { <span class="badge b-copper">{{ 'product.badge.promo' | t }}</span> }
          @if (p.is_new) { <span class="badge b-green">{{ 'product.badge.new' | t }}</span> }
          @if (p.is_best_seller) { <span class="badge b-dark">{{ 'product.badge.best' | t }}</span> }
        </div>
      </div>
      <div class="body">
        @if (p.category) { <span class="cat">{{ p.category.name }}</span> }
        <h3 class="name">{{ p.name }}</h3>
        <div class="moq"><app-icon [name]="'layers'" [size]="14" /> {{ 'product.moq' | t: { n: p.moq, unit: p.base_unit_label } }}</div>
        <div class="pricing">
          @if (displayPrice() !== null) {
            @if (p.has_tiers || promo()) { <span class="from">{{ 'product.from' | t }}</span> }
            <span class="price">{{ displayPrice() | money }}</span>
            <span class="per">{{ 'product.per' | t: { unit: p.base_unit_label } }}</span>
            @if (promo()) { <span class="price-old small">{{ p.retail_price | money }}</span> }
          } @else {
            <span class="muted small">{{ 'product.price_on_request' | t }}</span>
          }
        </div>
      </div>
      <div class="foot">
        @if (outOfStock()) {
          <span class="badge b-red">{{ 'product.out_of_stock' | t }}</span>
        } @else {
          <span class="cta">{{ 'product.view' | t }} <app-icon [name]="'arrow'" [size]="16" /></span>
        }
      </div>
    </a>
  `,
  styles: `
    :host { display: block; }
    .card-link { display: flex; flex-direction: column; height: 100%; background: #fff; border: 1px solid var(--ink-200); border-radius: var(--radius-lg);
      overflow: hidden; color: inherit; transition: box-shadow .2s var(--ease), transform .2s var(--ease), border-color .2s; }
    .card-link:hover { box-shadow: var(--shadow); transform: translateY(-2px); border-color: var(--brand-200); }
    .media { position: relative; aspect-ratio: 1 / 1; background: var(--paper); display: grid; place-items: center; }
    .media img { width: 100%; height: 100%; object-fit: cover; }
    .placeholder { color: var(--brand-300); }
    .badges { position: absolute; top: 10px; inset-inline-start: 10px; display: flex; flex-direction: column; gap: 4px; align-items: flex-start; }
    .body { padding: 14px 14px 6px; flex: 1; display: flex; flex-direction: column; gap: 6px; }
    .cat { font-size: .72rem; text-transform: uppercase; letter-spacing: .06em; color: var(--brand-700); font-weight: 700; }
    .name { font-size: .98rem; font-weight: 700; margin: 0; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; min-height: 2.4em; }
    .moq { display: flex; align-items: center; gap: 4px; font-size: .78rem; color: var(--ink-500); }
    .pricing { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 6px; margin-top: auto; }
    .from { font-size: .75rem; color: var(--ink-500); }
    .price { font-size: 1.15rem; color: var(--brand-800); }
    .per { font-size: .78rem; color: var(--ink-500); }
    .foot { padding: 10px 14px 14px; }
    .cta { display: inline-flex; align-items: center; gap: 6px; font: 600 .85rem var(--font-display); color: var(--brand-700); }
    [dir='rtl'] .cta app-icon { transform: scaleX(-1); }
    @media (max-width: 600px) { .body { padding: 10px 10px 4px; } .foot { padding: 6px 10px 10px; } .price { font-size: 1rem; } }
  `,
})
export class ProductCard {
  readonly product = input.required<ProductListItem>();
  readonly promo = computed(() => {
    const p = this.product();
    return p.discount_price !== null && p.retail_price !== null && p.discount_price < p.retail_price;
  });
  readonly displayPrice = computed(() => this.product().from_price ?? this.product().retail_price);
  readonly outOfStock = computed(() => {
    const p = this.product();
    return p.track_stock && !p.allow_backorder && p.stock_quantity < p.moq;
  });
}
