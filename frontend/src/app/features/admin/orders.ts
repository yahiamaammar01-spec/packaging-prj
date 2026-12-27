import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { OrderListItem, Page } from '../../core/models/api.models';
import { AdminApi } from '../../core/services/admin-api';
import { errorMessage, saveBlob } from '../../core/services/api';
import { ToastService } from '../../core/services/toast';
import { Icon } from '../../shared/components/icon';
import { Pagination, StatusBadge } from '../../shared/components/ui';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { ORDER_STATUS_FR, PAYMENT_STATUS_FR } from './admin-shared';

@Component({
  selector: 'app-admin-orders',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, DatePipe, Icon, Pagination, StatusBadge, MoneyPipe],
  template: `
    <div class="row head"><h1>Commandes</h1><span class="spacer"></span>
      <button class="btn btn-light btn-sm" (click)="export()"><app-icon [name]="'download'" [size]="16" /> Export CSV</button></div>
    <div class="card filters">
      <input class="input input-sm" placeholder="Référence, client, téléphone, e-mail…" [(ngModel)]="q" (keyup.enter)="load(1)" />
      <select class="select input-sm" [(ngModel)]="st" (ngModelChange)="load(1)"><option value="">Tous statuts</option>@for (s of statuses; track s) { <option [value]="s">{{ labels[s] }}</option> }</select>
      <select class="select input-sm" [(ngModel)]="pay" (ngModelChange)="load(1)"><option value="">Tous paiements</option>@for (s of payStatuses; track s) { <option [value]="s">{{ payLabels[s] }}</option> }</select>
      <label class="small">Du <input class="input input-sm" type="date" [(ngModel)]="from" (change)="load(1)" /></label>
      <label class="small">au <input class="input input-sm" type="date" [(ngModel)]="to" (change)="load(1)" /></label>
      <button class="btn btn-sm" (click)="load(1)">Filtrer</button>
    </div>
    @if (page(); as p) {
      <div class="card table-wrap">
        <table class="table">
          <thead><tr><th>Référence</th><th>Date</th><th>Client</th><th>Ville</th><th class="num">Articles</th><th class="num">Total</th><th>Paiement</th><th>Statut</th></tr></thead>
          <tbody>
            @for (o of p.items; track o.id) {
              <tr class="click" [routerLink]="['/admin/commandes', o.id]">
                <td><a [routerLink]="['/admin/commandes', o.id]"><strong>{{ o.reference }}</strong></a></td>
                <td>{{ o.created_at | date: 'dd/MM/yy HH:mm' }}</td>
                <td>{{ o.customer_name }}@if (o.company_name) { <div class="muted small">{{ o.company_name }}</div> }<div class="muted small">{{ o.phone }}</div></td>
                <td>{{ o.city }}</td><td class="num">{{ o.item_count }}</td><td class="num price">{{ o.total | money }}</td>
                <td><app-status [status]="o.payment_status" [label]="payLabels[o.payment_status]" /></td>
                <td><app-status [status]="o.status" [label]="labels[o.status]" /></td>
              </tr>
            } @empty { <tr><td colspan="8" class="muted center">Aucune commande.</td></tr> }
          </tbody>
        </table>
      </div>
      <div class="row"><span class="muted small">{{ p.total }} commande(s)</span><span class="spacer"></span><app-pagination [page]="p.page" [pages]="p.pages" (go)="load($event)" /></div>
    } @else { <div class="spinner"></div> }
  `,
  styles: `
    .head { margin-bottom: 14px; h1 { margin: 0; } }
    .filters { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; padding: 12px; margin-bottom: 14px; input:first-child { max-width: 280px; } select, label input { width: auto; } }
    .click { cursor: pointer; } .click:hover td { background: var(--paper-light); }
  `,
})
export class AdminOrders {
  readonly status = input<string>('');
  private api = inject(AdminApi);
  private toast = inject(ToastService);
  readonly labels = ORDER_STATUS_FR;
  readonly payLabels = PAYMENT_STATUS_FR;
  readonly statuses = Object.keys(ORDER_STATUS_FR);
  readonly payStatuses = Object.keys(PAYMENT_STATUS_FR);
  readonly page = signal<Page<OrderListItem> | null>(null);
  q = ''; st = ''; pay = ''; from = ''; to = '';

  ngOnInit(): void { this.st = this.status(); this.load(1); }
  private query() { return { q: this.q || null, status: this.st || null, payment_status: this.pay || null, date_from: this.from || null, date_to: this.to || null }; }
  load(n: number): void {
    this.api.orders({ ...this.query(), page: n }).subscribe({ next: (p) => this.page.set(p), error: (e) => this.toast.error(errorMessage(e)) });
  }
  export(): void {
    this.api.exportOrders(this.query()).subscribe({ next: (b) => saveBlob(b, 'commandes.csv'), error: (e) => this.toast.error(errorMessage(e)) });
  }
}
