import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { TranslatePipe } from '../../core/i18n/i18n';
import { Auth } from '../../core/services/auth';
import { Shop } from '../../core/services/shop';
import { Icon } from '../../shared/components/icon';
import { ProductCard } from '../../shared/components/product-card';

@Component({
  selector: 'app-wholesale',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, Icon, ProductCard],
  template: `
    <section class="hero">
      <div class="container">
        <span class="kicker">B2B</span>
        <h1>{{ 'home.wholesale.title' | t }}</h1>
        <p class="lead">{{ 'home.wholesale.text' | t }}</p>
        <div class="row">
          @if (!auth.isLoggedIn()) { <a class="btn btn-lg" routerLink="/inscription" [queryParams]="{ type: 'pro' }">{{ 'home.wholesale.cta' | t }}</a> }
          @else if (!auth.isApprovedBusiness()) { <a class="btn btn-lg" routerLink="/compte/professionnel">{{ 'home.wholesale.cta' | t }}</a> }
          <a class="btn btn-lg btn-light" routerLink="/devis">{{ 'nav.quote' | t }}</a>
        </div>
      </div>
    </section>
    <div class="container">
      <div class="steps grid grid-3">
        <div class="card card-pad"><app-icon [name]="'user'" [size]="28" /><h3>1. {{ 'auth.register' | t }}</h3><p class="muted">{{ 'auth.business_pending' | t }}</p></div>
        <div class="card card-pad"><app-icon [name]="'layers'" [size]="28" /><h3>2. {{ 'product.tiers.title' | t }}</h3><p class="muted">{{ 'home.promo.text' | t }}</p></div>
        <div class="card card-pad"><app-icon [name]="'brush'" [size]="28" /><h3>3. {{ 'home.custom.title' | t }}</h3><p class="muted">{{ 'home.custom.text' | t }}</p></div>
      </div>
      <section class="section-sm">
        <h2>{{ 'home.featured' | t }}</h2>
        <div class="products-grid">@for (p of products(); track p.id) { <app-product-card [product]="p" /> }</div>
      </section>
    </div>
  `,
  styles: `
    .hero { background: linear-gradient(120deg, var(--ink-900), var(--ink-800)); color: var(--ink-200); padding: 64px 0; h1 { color: #fff; } .kicker { color: var(--brand-300); } }
    .lead { max-width: 640px; font-size: 1.05rem; margin-bottom: 24px; }
    .steps { margin-top: -32px; app-icon { color: var(--brand-600); } }
  `,
})
export class Wholesale {
  readonly auth = inject(Auth);
  private shop = inject(Shop);
  readonly products = toSignal(this.shop.products({ page_size: 8, sort: '-created_at' }).pipe(map((p) => p.items.filter((i) => i.has_tiers || i.moq > 1).slice(0, 8))), { initialValue: [] });
}
