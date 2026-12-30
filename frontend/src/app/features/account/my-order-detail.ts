import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/i18n';
import { Order } from '../../core/models/api.models';
import { errorMessage } from '../../core/services/api';
import { Shop } from '../../core/services/shop';
import { ToastService } from '../../core/services/toast';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { StatusBadge } from '../../shared/components/ui';
import { OrderTimeline } from '../orders/order-timeline';

@Component({
  selector: 'app-my-order-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DatePipe, TranslatePipe, MoneyPipe, StatusBadge, OrderTimeline],
  template: `
    @if (order(); as o) {
      <div class="stack">
        <div class="card card-pad">
          <div class="row"><a routerLink="/compte/commandes" class="btn btn-ghost btn-sm">← {{ 'common.back' | t }}</a><span class="spacer"></span><app-status [status]="o.status" /></div>
          <h2>{{ o.reference }}</h2>
          <p class="muted small">{{ o.created_at | date: 'dd/MM/yyyy HH:mm' }} · {{ 'checkout.cod' | t }} · {{ o.shipping_method_name }}</p>
          <app-order-timeline [status]="o.status" [history]="o.history" />
        </div>
        <div class="card card-pad">
          <div class="table-wrap"><table class="table">
            <thead><tr><th>{{ 'order.items' | t }}</th><th class="num">{{ 'product.quantity' | t }}</th><th class="num">{{ 'cart.unit_price' | t }}</th><th class="num">{{ 'cart.line_total' | t }}</th></tr></thead>
            <tbody>
              @for (i of o.items; track i.id) {
                <tr><td><strong>{{ i.product_name }}</strong><div class="muted small">{{ i.sku }} {{ i.variant_name ?? '' }}</div></td>
                  <td class="num">{{ i.quantity }} × {{ i.unit_label }}</td><td class="num">{{ i.unit_price | money }}</td><td class="num price">{{ i.line_total | money }}</td></tr>
              }
            </tbody>
          </table></div>
          <dl class="tot">
            <dt>{{ 'cart.subtotal' | t }}</dt><dd>{{ o.subtotal | money }}</dd>
            <dt>{{ 'cart.shipping' | t }}</dt><dd>{{ o.shipping_fee | money }}</dd>
            <dt><strong>{{ 'cart.total' | t }}</strong></dt><dd><strong>{{ o.total | money }}</strong></dd>
          </dl>
        </div>
        <div class="card card-pad grid grid-2">
          <div><h3>{{ 'checkout.delivery' | t }}</h3><p>{{ o.customer_name }}<br />{{ o.address_line1 }}<br />@if (o.address_line2) { {{ o.address_line2 }}<br /> }{{ o.postal_code }} {{ o.city }}<br />{{ o.phone }}</p></div>
          @if (o.notes) { <div><h3>{{ 'checkout.notes' | t }}</h3><p>{{ o.notes }}</p></div> }
        </div>
        @if (o.status === 'pending') { <div><button class="btn btn-danger" (click)="cancel(o.reference)">{{ 'account.cancel_order' | t }}</button></div> }
      </div>
    } @else { <div class="spinner"></div> }
  `,
  styles: `.tot { display: grid; grid-template-columns: 1fr auto; gap: 6px 16px; max-width: 320px; margin: 16px 0 0 auto; dd { margin: 0; text-align: end; } }`,
})
export class MyOrderDetail {
  readonly reference = input.required<string>();
  private shop = inject(Shop);
  private toast = inject(ToastService);
  readonly order = signal<Order | null>(null);

  ngOnInit(): void { this.shop.myOrder(this.reference()).subscribe((o) => this.order.set(o)); }
  cancel(ref: string): void {
    if (!confirm('Annuler cette commande ?')) return;
    this.shop.cancelMyOrder(ref).subscribe({ next: (o) => this.order.set(o), error: (e) => this.toast.error(errorMessage(e)) });
  }
}
