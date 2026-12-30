import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/i18n';
import { Order } from '../../core/models/api.models';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { Icon } from '../../shared/components/icon';

@Component({
  selector: 'app-confirmation',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, MoneyPipe, Icon],
  template: `
    <div class="container narrow">
      <div class="card card-pad box">
        <span class="ok"><app-icon [name]="'check'" [size]="34" /></span>
        <h1>{{ 'order.confirmed.title' | t }}</h1>
        <p class="muted">{{ 'order.confirmed.text' | t }}</p>
        <div class="ref"><span class="muted small">{{ 'order.reference' | t }}</span><strong>{{ reference() }}</strong></div>
        @if (order; as o) {
          <div class="lines">
            @for (i of o.items; track i.id) { <div class="l"><span>{{ i.quantity }} × {{ i.product_name }}</span><span>{{ i.line_total | money }}</span></div> }
            <div class="l tot"><span>{{ 'cart.total' | t }}</span><span>{{ o.total | money }}</span></div>
          </div>
          <p class="small muted">{{ 'checkout.cod' | t }} · {{ o.shipping_method_name }}</p>
        }
        <div class="row center-row">
          <a class="btn" routerLink="/suivi-commande" [queryParams]="{ ref: reference() }" [state]="{ email: order?.email }">{{ 'order.track' | t }}</a>
          <a class="btn btn-light" routerLink="/catalogue">{{ 'cart.continue' | t }}</a>
        </div>
      </div>
    </div>
  `,
  styles: `
    .narrow { max-width: 640px; padding-top: 48px; }
    .box { text-align: center; display: flex; flex-direction: column; align-items: center; gap: 8px; }
    .ok { width: 68px; height: 68px; border-radius: 50%; background: var(--brand-100); color: var(--brand-700); display: grid; place-items: center; margin-bottom: 8px; }
    .ref { display: flex; flex-direction: column; padding: 12px 24px; border-radius: var(--radius); background: var(--paper); strong { font: 800 1.4rem var(--font-display); letter-spacing: .04em; } }
    .lines { width: 100%; text-align: start; margin: 12px 0; }
    .l { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid var(--ink-100); font-size: .9rem; }
    .tot { font-weight: 800; border: 0; }
    .center-row { justify-content: center; margin-top: 8px; }
  `,
})
export class Confirmation {
  readonly reference = input.required<string>();
  readonly order: Order | undefined = inject(Router).getCurrentNavigation()?.extras.state?.['order'] ?? history.state?.order;
}
