import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/i18n';
import { Page, QuotationListItem } from '../../core/models/api.models';
import { Shop } from '../../core/services/shop';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { Pagination, StatusBadge } from '../../shared/components/ui';

@Component({
  selector: 'app-my-quotations',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DatePipe, TranslatePipe, MoneyPipe, StatusBadge, Pagination],
  template: `
    <div class="card card-pad">
      <div class="row"><h2>{{ 'account.quotations' | t }}</h2><span class="spacer"></span><a class="btn btn-sm" routerLink="/devis">{{ 'quote.request' | t }}</a></div>
      @if (page(); as p) {
        @if (p.items.length) {
          <div class="table-wrap"><table class="table">
            <thead><tr><th>{{ 'order.reference' | t }}</th><th>{{ 'quote.product_type' | t }}</th><th>{{ 'order.date' | t }}</th><th>{{ 'order.status' | t }}</th><th class="num">{{ 'quote.offer' | t }}</th><th></th></tr></thead>
            <tbody>
              @for (q of p.items; track q.id) {
                <tr>
                  <td><strong>{{ q.reference }}</strong></td>
                  <td>{{ q.product_type }}<div class="muted small">{{ q.quantity }} u.</div></td>
                  <td>{{ q.created_at | date: 'dd/MM/yyyy' }}</td>
                  <td><app-status [status]="q.status" prefix="qstatus." /></td>
                  <td class="num">@if (q.offer_total !== null) { {{ q.offer_total | money }} } @else { – }</td>
                  <td class="num"><a class="btn btn-light btn-sm" [routerLink]="['/devis', q.reference]">{{ 'product.view' | t }}</a></td>
                </tr>
              }
            </tbody>
          </table></div>
          <app-pagination [page]="p.page" [pages]="p.pages" (go)="load($event)" />
        } @else { <p class="muted">{{ 'account.no_quotes' | t }}</p> }
      } @else { <div class="spinner"></div> }
    </div>
  `,
})
export class MyQuotations {
  private shop = inject(Shop);
  readonly page = signal<Page<QuotationListItem> | null>(null);
  constructor() { this.load(1); }
  load(n: number): void { this.shop.myQuotations(n).subscribe((p) => this.page.set(p)); }
}
