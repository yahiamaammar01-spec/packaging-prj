import { Injectable, inject, signal } from '@angular/core';
import { Observable, map, shareReplay } from 'rxjs';
import {
  Address,
  BusinessProfile,
  Category,
  Facets,
  Order,
  OrderListItem,
  OrderTrack,
  Page,
  PriceQuote,
  ProductDetail,
  ProductListItem,
  PublicSettings,
  Quotation,
  QuotationListItem,
  ShippingMethod,
} from '../models/api.models';
import { Api, toParams } from './api';

export interface CatalogQuery {
  q?: string;
  category?: string;
  featured?: boolean;
  best_seller?: boolean;
  new?: boolean;
  in_stock?: boolean;
  min_price?: number;
  max_price?: number;
  material?: string;
  color?: string;
  sort?: string;
  page?: number;
  page_size?: number;
}

/** Public storefront + customer-account API calls. */
@Injectable({ providedIn: 'root' })
export class Shop {
  private api = inject(Api);
  private categories$?: Observable<Category[]>;
  readonly settings = signal<PublicSettings | null>(null);

  loadSettings(): Promise<void> {
    return new Promise((resolve) =>
      this.api.get<PublicSettings>('/settings/public').subscribe({ next: (s) => { this.settings.set(s); resolve(); }, error: () => resolve() }),
    );
  }

  categories(): Observable<Category[]> {
    this.categories$ ??= this.api.get<Category[]>('/categories').pipe(shareReplay(1));
    return this.categories$;
  }

  /** Top-level categories that currently have at least one active product (menu, footer). */
  categoriesWithProducts(): Observable<Category[]> {
    return this.categories().pipe(map((cats) => cats.filter((c) => c.product_count > 0)));
  }
  category(slug: string) { return this.api.get<Category>(`/categories/${slug}`); }
  products(q: CatalogQuery) { return this.api.get<Page<ProductListItem>>('/products', q as Record<string, never>); }
  facets(category?: string) { return this.api.get<Facets>('/products/facets', { category }); }
  product(slug: string) { return this.api.get<ProductDetail>(`/products/${slug}`); }
  related(id: number) { return this.api.get<ProductListItem[]>(`/products/${id}/related`); }
  price(id: number, quantity: number, unitId?: number | null, variantId?: number | null) {
    return this.api.get<PriceQuote>(`/products/${id}/price`, { quantity, unit_id: unitId ?? null, variant_id: variantId ?? null });
  }
  shippingMethods() { return this.api.get<ShippingMethod[]>('/shipping-methods'); }
  track(reference: string, email: string) { return this.api.get<OrderTrack>('/orders/track', { reference, email }); }
  contact(payload: unknown) { return this.api.post('/contact', payload); }

  submitQuotation(data: unknown, logos: File[], references: File[]) {
    const fd = new FormData();
    fd.append('data', JSON.stringify(data));
    logos.forEach((f) => fd.append('logo', f, f.name));
    references.forEach((f) => fd.append('references', f, f.name));
    return this.api.post<{ reference: string; access_token: string; status: string }>('/quotations', fd);
  }
  quotation(reference: string, token?: string | null) { return this.api.get<Quotation>(`/quotations/${reference}`, { token }); }
  respondQuotation(reference: string, accept: boolean, note: string, token?: string | null) {
    return this.api.post<Quotation>(`/quotations/${reference}/${accept ? 'accept' : 'reject'}`, { note }, { token });
  }

  // ---- account ----
  myOrders(page = 1) { return this.api.get<Page<OrderListItem>>('/account/orders', { page }); }
  myOrder(ref: string) { return this.api.get<Order>(`/account/orders/${ref}`); }
  cancelMyOrder(ref: string) { return this.api.post<Order>(`/account/orders/${ref}/cancel`); }
  myQuotations(page = 1) { return this.api.get<Page<QuotationListItem>>('/account/quotations', { page }); }
  addresses() { return this.api.get<Address[]>('/account/addresses'); }
  saveAddress(a: Address) { return a.id ? this.api.put<Address>(`/account/addresses/${a.id}`, a) : this.api.post<Address>('/account/addresses', a); }
  deleteAddress(id: number) { return this.api.delete(`/account/addresses/${id}`); }
  saveBusinessProfile(p: Partial<BusinessProfile>) { return this.api.put<BusinessProfile>('/account/business-profile', p); }
  updateProfile(p: unknown) { return this.api.patch('/auth/me', p); }
  changePassword(current_password: string, new_password: string) { return this.api.post('/auth/change-password', { current_password, new_password }); }
}

export { toParams };
