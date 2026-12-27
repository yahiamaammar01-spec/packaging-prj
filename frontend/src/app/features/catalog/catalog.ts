import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { catchError, combineLatest, map, of, switchMap, tap } from 'rxjs';
import { Category, Facets, Page, ProductListItem } from '../../core/models/api.models';
import { TranslatePipe } from '../../core/i18n/i18n';
import { CatalogQuery, Shop } from '../../core/services/shop';
import { Icon } from '../../shared/components/icon';
import { ProductCard } from '../../shared/components/product-card';
import { Pagination } from '../../shared/components/ui';

@Component({
  selector: 'app-catalog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, FormsModule, TranslatePipe, Icon, ProductCard, Pagination],
  templateUrl: './catalog.html',
  styleUrl: './catalog.scss',
})
export class Catalog {
  private shop = inject(Shop);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private title = inject(Title);

  readonly loading = signal(true);
  readonly error = signal(false);
  readonly filtersOpen = signal(false);
  readonly categories = toSignal(this.shop.categories(), { initialValue: [] as Category[] });

  private readonly state$ = combineLatest([this.route.paramMap, this.route.queryParamMap]).pipe(
    map(([p, q]) => ({
      slug: p.get('slug') ?? undefined,
      q: q.get('q') ?? undefined,
      sort: q.get('sort') ?? '-created_at',
      page: Number(q.get('page') ?? 1),
      material: q.get('material') ?? undefined,
      color: q.get('color') ?? undefined,
      min_price: q.get('min') ? Number(q.get('min')) : undefined,
      max_price: q.get('max') ? Number(q.get('max')) : undefined,
      in_stock: q.get('stock') === '1',
    })),
  );
  readonly state = toSignal(this.state$, { requireSync: true });

  readonly category = toSignal(
    this.state$.pipe(
      map((s) => s.slug),
      switchMap((slug) => (slug ? this.shop.category(slug).pipe(catchError(() => of(null))) : of(null))),
      tap((c) => this.title.setTitle(`${c?.seo_title || c?.name || 'Catalogue'} — Eco Film`)),
    ),
    { initialValue: null },
  );

  readonly facets = toSignal(
    this.state$.pipe(map((s) => s.slug), switchMap((slug) => this.shop.facets(slug).pipe(catchError(() => of(null))))),
    { initialValue: null as Facets | null },
  );

  readonly result = toSignal(
    this.state$.pipe(
      tap(() => { this.loading.set(true); this.error.set(false); }),
      switchMap((s) => {
        const query: CatalogQuery = { q: s.q, category: s.slug, sort: s.sort, page: s.page, page_size: 24, material: s.material, color: s.color,
          min_price: s.min_price, max_price: s.max_price, in_stock: s.in_stock || undefined };
        return this.shop.products(query).pipe(catchError(() => { this.error.set(true); return of(null); }));
      }),
      tap(() => this.loading.set(false)),
    ),
    { initialValue: null as Page<ProductListItem> | null },
  );

  readonly heading = computed(() => this.category()?.name ?? null);
  minPrice: number | null = null;
  maxPrice: number | null = null;

  readonly sorts = [
    { v: '-created_at', k: 'catalog.sort.newest' },
    { v: 'retail_price', k: 'catalog.sort.price_asc' },
    { v: '-retail_price', k: 'catalog.sort.price_desc' },
    { v: 'name', k: 'catalog.sort.name' },
  ];

  setQuery(params: Record<string, string | number | null>): void {
    this.router.navigate([], { relativeTo: this.route, queryParams: { ...params, page: params['page'] ?? null }, queryParamsHandling: 'merge' });
  }
  applyPrice(): void {
    this.setQuery({ min: this.minPrice || null, max: this.maxPrice || null });
  }
  clear(): void {
    this.minPrice = this.maxPrice = null;
    this.router.navigate([], { relativeTo: this.route, queryParams: this.state().q ? { q: this.state().q } : {} });
  }
}
