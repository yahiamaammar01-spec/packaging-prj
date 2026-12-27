import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { Cart, Order } from '../models/api.models';
import { Api } from './api';

export const CART_TOKEN_KEY = 'ef_cart';

/** Server-side cart. Prices are always computed by the backend; the frontend only sends product, unit and quantity. */
@Injectable({ providedIn: 'root' })
export class CartService {
  private api = inject(Api);
  readonly cart = signal<Cart | null>(null);
  readonly count = computed(() => this.cart()?.item_count ?? 0);
  readonly drawerOpen = signal(false);

  load(shippingMethodId?: number | null): Observable<Cart> {
    return this.api.get<Cart>('/cart', { shipping_method_id: shippingMethodId ?? null }).pipe(tap((c) => this.set(c)));
  }

  add(productId: number, quantity: number, unitId?: number | null, variantId?: number | null): Observable<Cart> {
    return this.api
      .post<Cart>('/cart/items', { product_id: productId, quantity, unit_id: unitId ?? null, variant_id: variantId ?? null })
      .pipe(tap((c) => this.set(c)));
  }

  update(itemId: number, quantity: number, unitId?: number | null): Observable<Cart> {
    return this.api.patch<Cart>(`/cart/items/${itemId}`, { quantity, unit_id: unitId ?? null }).pipe(tap((c) => this.set(c)));
  }

  remove(itemId: number): Observable<Cart> {
    return this.api.delete<Cart>(`/cart/items/${itemId}`).pipe(tap((c) => this.set(c)));
  }

  checkout(payload: unknown): Observable<Order> {
    return this.api.post<Order>('/orders', payload).pipe(tap(() => this.load().subscribe()));
  }

  private set(c: Cart): void {
    localStorage.setItem(CART_TOKEN_KEY, c.token);
    this.cart.set(c);
  }
}
