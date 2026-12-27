import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Meta, Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { Subject, catchError, debounceTime, of, switchMap } from 'rxjs';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { PriceQuote, ProductDetail, ProductListItem } from '../../core/models/api.models';
import { errorMessage } from '../../core/services/api';
import { Auth } from '../../core/services/auth';
import { CartService } from '../../core/services/cart';
import { Shop } from '../../core/services/shop';
import { ToastService } from '../../core/services/toast';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { Icon } from '../../shared/components/icon';
import { ProductCard } from '../../shared/components/product-card';
import { QtyStepper } from '../../shared/components/qty-stepper';
import { TierTable } from '../../shared/components/tier-table';

@Component({
  selector: 'app-product-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, FormsModule, TranslatePipe, MoneyPipe, Icon, ProductCard, QtyStepper, TierTable],
  templateUrl: './product-detail.html',
  styleUrl: './product-detail.scss',
})
export class ProductDetailPage {
  readonly slug = input.required<string>();
  private shop = inject(Shop);
  private cart = inject(CartService);
  private toast = inject(ToastService);
  private i18n = inject(I18n);
  private title = inject(Title);
  private meta = inject(Meta);
  private router = inject(Router);
  readonly auth = inject(Auth);

  readonly product = signal<ProductDetail | null>(null);
  readonly notFound = signal(false);
  readonly related = signal<ProductListItem[]>([]);
  readonly activeImage = signal(0);
  readonly quantity = signal(1);
  readonly unitId = signal<number | null>(null);
  readonly variantId = signal<number | null>(null);
  readonly quote = signal<PriceQuote | null>(null);
  readonly adding = signal(false);
  readonly addedOpen = signal(false);
  private quote$ = new Subject<void>();

  readonly unit = computed(() => this.product()?.units.find((u) => u.id === this.unitId()) ?? null);
  readonly unitsPer = computed(() => this.unit()?.units_per ?? 1);
  readonly baseQty = computed(() => this.quantity() * this.unitsPer());
  readonly minQty = computed(() => Math.max(1, Math.ceil((this.product()?.moq ?? 1) / this.unitsPer())));
  readonly specs = computed(() => {
    const p = this.product();
    if (!p) return [];
    const t = (k: string) => this.i18n.t(k);
    const dims = [p.length, p.width, p.height].filter((v) => v !== null);
    const rows: { k: string; v: string }[] = [];
    if (p.material) rows.push({ k: t('product.material'), v: p.material });
    if (dims.length) rows.push({ k: t('product.dimensions'), v: `${dims.join(' × ')} ${p.dimension_unit}` });
    if (p.thickness !== null) rows.push({ k: t('product.thickness'), v: `${p.thickness} ${p.thickness_unit}` });
    if (p.weight !== null) rows.push({ k: t('product.weight'), v: `${p.weight} ${p.weight_unit}` });
    if (p.color) rows.push({ k: t('product.color'), v: p.color });
    if (p.packaging_type) rows.push({ k: t('product.packaging'), v: p.packaging_type });
    if (p.available_sizes?.length) rows.push({ k: t('product.sizes'), v: p.available_sizes.join(', ') });
    for (const av of p.attribute_values) rows.push({ k: av.attribute.name, v: `${av.value}${av.attribute.unit ? ' ' + av.attribute.unit : ''}` });
    return rows;
  });
  readonly onSale = computed(() => {
    const p = this.product();
    return !!p && p.discount_price !== null && p.retail_price !== null && p.discount_price < p.retail_price;
  });

  constructor() {
    effect(() => {
      const slug = this.slug();
      untracked(() => this.load(slug));
    });
    effect(() => {
      this.quantity(); this.unitId(); this.variantId();
      untracked(() => this.quote$.next());
    });
    this.quote$
      .pipe(
        debounceTime(200),
        switchMap(() => {
          const p = this.product();
          if (!p || p.retail_price === null && !p.variants.some((v) => v.retail_price !== null)) return of(null);
          if (p.variants.length && !this.variantId()) return of(null);
          return this.shop.price(p.id, this.quantity(), this.unitId(), this.variantId()).pipe(catchError(() => of(null)));
        }),
      )
      .subscribe((q) => this.quote.set(q));
  }

  private load(slug: string): void {
    this.product.set(null);
    this.notFound.set(false);
    this.shop.product(slug).subscribe({
      next: (p) => {
        this.product.set(p);
        this.activeImage.set(0);
        const def = p.units.find((u) => u.is_default) ?? null;
        this.unitId.set(def?.id ?? null);
        this.variantId.set(p.variants.length === 1 ? p.variants[0].id : null);
        this.quantity.set(Math.max(1, Math.ceil(p.moq / (def?.units_per ?? 1))));
        this.title.setTitle(`${p.seo_title || p.name} — Eco Film`);
        this.meta.updateTag({ name: 'description', content: p.seo_description || p.short_description || p.name });
        this.shop.related(p.id).subscribe((r) => this.related.set(r.slice(0, 4)));
        this.quote$.next();
      },
      error: () => this.notFound.set(true),
    });
  }

  onUnitChange(id: number | null): void {
    const prevBase = this.baseQty();
    this.unitId.set(id);
    this.quantity.set(Math.max(this.minQty(), Math.ceil(prevBase / this.unitsPer())));
  }

  addToCart(): void {
    const p = this.product();
    if (!p) return;
    this.adding.set(true);
    this.cart.add(p.id, this.quantity(), this.unitId(), this.variantId()).subscribe({
      next: () => { this.adding.set(false); this.addedOpen.set(true); },
      error: (e) => { this.adding.set(false); this.toast.error(errorMessage(e)); },
    });
  }

  goCart(): void {
    this.router.navigateByUrl('/panier');
  }
}
