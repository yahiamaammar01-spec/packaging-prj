import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/i18n';
import { OrderListItem, Page } from '../../core/models/api.models';
import { Shop } from '../../core/services/shop';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { Pagination, StatusBadge } from '../../shared/components/ui';

@Component({
  selector: 'app-my-orders',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DatePipe, TranslatePipe, MoneyPipe, StatusBadge, Pagination],
  template: `
    <div class="card card-pad">
      <h2>{{ 'account.orders' | t }}</h2>
      @if (page(); as p) {
        @if (p.items.length) {
          <div class="table-wrap"><table class="table">
            <thead><tr><th>{{ 'order.reference' | t }}</th><th>{{ 'order.date' | t }}</th><th>{{ 'order.status' | t }}</th><th class="num">{{ 'cart.total' | t }}</th><th></th></tr></thead>
            <tbody>
              @for (o of p.items; track o.id) {
                <tr>
                  <td><strong>{{ o.reference }}</strong><div class="muted small">{{ o.item_count }} art.</div></td>
                  <td>{{ o.created_at | date: 'dd/MM/yyyy' }}</td>
                  <td><app-status [status]="o.status" /></td>
                  <td class="num price">{{ o.total | money }}</td>
                  <td class="num"><a class="btn btn-light btn-sm" [routerLink]="['/compte/commandes', o.reference]">{{ 'product.view' | t }}</a></td>
                </tr>
              }
            </tbody>
          </table></div>
          <app-pagination [page]="p.page" [pages]="p.pages" (go)="load($event)" />
        } @else {
          <p class="muted">{{ 'account.no_orders' | t }}</p>
          <a class="btn" routerLink="/catalogue">{{ 'nav.catalog' | t }}</a>
        }
      } @else { <div class="spinner"></div> }
    </div>
  `,
})
export class MyOrders {
  private shop = inject(Shop);
  readonly page = signal<Page<OrderListItem> | null>(null);
  constructor() { this.load(1); }
  load(n: number): void { this.shop.myOrders(n).subscribe((p) => this.page.set(p)); }
}
