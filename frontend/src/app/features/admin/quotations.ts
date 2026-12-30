import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Page, QuotationListItem } from '../../core/models/api.models';
import { AdminApi } from '../../core/services/admin-api';
import { errorMessage } from '../../core/services/api';
import { ToastService } from '../../core/services/toast';
import { Pagination, StatusBadge } from '../../shared/components/ui';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { QUOTE_STATUS_FR } from './admin-shared';

@Component({
  selector: 'app-admin-quotations',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, DatePipe, Pagination, StatusBadge, MoneyPipe],
  template: `
    <h1>Demandes de devis</h1>
    <div class="card filters">
      <input class="input input-sm" placeholder="Référence, client, produit…" [(ngModel)]="q" (keyup.enter)="load(1)" />
      <select class="select input-sm" [(ngModel)]="st" (ngModelChange)="load(1)"><option value="">Tous statuts</option>@for (s of statuses; track s) { <option [value]="s">{{ labels[s] }}</option> }</select>
      <button class="btn btn-sm" (click)="load(1)">Filtrer</button>
    </div>
    @if (page(); as p) {
      <div class="card table-wrap">
        <table class="table">
          <thead><tr><th>Référence</th><th>Date</th><th>Client</th><th>Produit</th><th class="num">Quantité</th><th class="num">Offre</th><th>Statut</th></tr></thead>
          <tbody>
            @for (r of p.items; track r.id) {
              <tr class="click" [routerLink]="['/admin/devis', r.id]">
                <td><a [routerLink]="['/admin/devis', r.id]"><strong>{{ r.reference }}</strong></a>@if (r.file_count) { <span class="muted small"> · {{ r.file_count }} fichier(s)</span> }</td>
                <td>{{ r.created_at | date: 'dd/MM/yy' }}</td>
                <td>{{ r.contact_name }}@if (r.company_name) { <div class="muted small">{{ r.company_name }}</div> }</td>
                <td>{{ r.product_type }}</td><td class="num">{{ r.quantity }}</td>
                <td class="num">@if (r.offer_total !== null) { {{ r.offer_total | money }} } @else { — }</td>
                <td><app-status [status]="r.status" [label]="labels[r.status]" /></td>
              </tr>
            } @empty { <tr><td colspan="7" class="muted center">Aucune demande.</td></tr> }
          </tbody>
        </table>
      </div>
      <app-pagination [page]="p.page" [pages]="p.pages" (go)="load($event)" />
    } @else { <div class="spinner"></div> }
  `,
  styles: `.filters { display: flex; gap: 10px; flex-wrap: wrap; padding: 12px; margin: 14px 0; input { max-width: 280px; } select { width: auto; } } .click { cursor: pointer; } .click:hover td { background: var(--paper-light); }`,
})
export class AdminQuotations {
  private api = inject(AdminApi);
  private toast = inject(ToastService);
  readonly labels = QUOTE_STATUS_FR;
  readonly statuses = Object.keys(QUOTE_STATUS_FR);
  readonly page = signal<Page<QuotationListItem> | null>(null);
  q = ''; st = '';
  constructor() { this.load(1); }
  load(n: number): void {
    this.api.quotations({ q: this.q || null, status: this.st || null, page: n }).subscribe({ next: (p) => this.page.set(p), error: (e) => this.toast.error(errorMessage(e)) });
  }
}
