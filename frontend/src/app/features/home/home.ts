import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of } from 'rxjs';
import { TranslatePipe } from '../../core/i18n/i18n';
import { ProductListItem } from '../../core/models/api.models';
import { Shop } from '../../core/services/shop';
import { Icon } from '../../shared/components/icon';
import { ProductCard } from '../../shared/components/product-card';

const HOME_PRODUCTS = 8;

@Component({
  selector: 'app-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, FormsModule, TranslatePipe, Icon, ProductCard],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home {
  readonly shop = inject(Shop);
  private router = inject(Router);
  q = '';

  /** Featured products first, completed with the latest other active products (max 8, no duplicates). */
  private readonly catalogue = toSignal(
    forkJoin({
      featured: this.shop.products({ featured: true, page_size: HOME_PRODUCTS }),
      latest: this.shop.products({ page_size: HOME_PRODUCTS, sort: '-created_at' }),
    }).pipe(
      map(({ featured, latest }) => {
        const seen = new Set(featured.items.map((p) => p.id));
        const items = [...featured.items, ...latest.items.filter((p) => !seen.has(p.id))].slice(0, HOME_PRODUCTS);
        return { items, hasFeatured: featured.items.length > 0 };
      }),
      catchError(() => of({ items: [] as ProductListItem[], hasFeatured: false })),
    ),
    { initialValue: null },
  );
  readonly products = computed(() => this.catalogue()?.items ?? null);
  readonly hasFeatured = computed(() => this.catalogue()?.hasFeatured ?? false);

  readonly advantages = [
    { icon: 'tag', t: 'home.adv.1.t', d: 'home.adv.1.d' },
    { icon: 'layers', t: 'home.adv.2.t', d: 'home.adv.2.d' },
    { icon: 'brush', t: 'home.adv.3.t', d: 'home.adv.3.d' },
    { icon: 'cash', t: 'home.adv.4.t', d: 'home.adv.4.d' },
  ];

  search(): void {
    this.router.navigate(['/catalogue'], { queryParams: this.q.trim() ? { q: this.q.trim() } : {} });
  }
}
