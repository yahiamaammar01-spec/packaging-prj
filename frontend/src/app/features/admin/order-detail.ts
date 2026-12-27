import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AdminOrder } from '../../core/models/api.models';
import { AdminApi } from '../../core/services/admin-api';
import { errorMessage } from '../../core/services/api';
import { ToastService } from '../../core/services/toast';
import { StatusBadge } from '../../shared/components/ui';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { ORDER_NEXT, ORDER_STATUS_FR, PAYMENT_STATUS_FR, PRICE_GROUP_FR } from './admin-shared';

@Component({
  selector: 'app-admin-order-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, DatePipe, StatusBadge, MoneyPipe],
  template: `
    @if (o(); as o) {
      <div class="row head">
        <a routerLink="/admin/commandes" class="btn btn-ghost btn-sm">← Commandes</a>
        <h1>{{ o.reference }}</h1><app-status [status]="o.status" [label]="labels[o.status]" />
        <app-status [status]="o.payment_status" [label]="payLabels[o.payment_status]" />
        <span class="spacer"></span><span class="muted small">{{ o.created_at | date: 'dd/MM/yyyy HH:mm' }}</span>
      </div>
      <div class="layout">
        <div class="col">
          <section class="card card-pad">
            <h3>Articles</h3>
            <div class="table-wrap"><table class="table">
              <thead><tr><th>Produit</th><th class="num">Quantité</th><th class="num">Prix unitaire</th><th>Tarif</th><th class="num">Total</th></tr></thead>
              <tbody>
                @for (i of o.items; track i.id) {
                  <tr><td><strong>{{ i.product_name }}</strong><div class="muted small">{{ i.sku }} {{ i.variant_name ?? '' }}</div></td>
                    <td class="num">{{ i.quantity }} × {{ i.unit_label }}@if (i.units_per > 1) { <div class="muted small">{{ i.base_quantity }} u.</div> }</td>
                    <td class="num">{{ i.unit_price | money }}</td><td class="small">{{ i.pricing_source }}</td><td class="num price">{{ i.line_total | money }}</td></tr>
                }
              </tbody>
            </table></div>
            <dl class="tot">
              <dt>Sous-total</dt><dd>{{ o.subtotal | money }}</dd>
              @if (o.discount_total > 0) { <dt>Remises</dt><dd>−{{ o.discount_total | money }}</dd> }
              <dt>Livraison ({{ o.shipping_method_name }})</dt><dd>{{ o.shipping_fee | money }}</dd>
              @if (o.tax_rate > 0) { <dt>TVA {{ o.tax_rate }}% {{ o.prices_include_tax ? '(incluse)' : '' }}</dt><dd>{{ o.tax_total | money }}</dd> }
              <dt><strong>Total</strong></dt><dd><strong>{{ o.total | money }}</strong></dd>
            </dl>
            <p class="muted small">Prix figés au moment de la commande (groupe tarifaire : {{ groups[o.price_group] ?? o.price_group }}).</p>
          </section>
          <section class="card card-pad">
            <h3>Historique</h3>
            <ul class="hist">
              @for (h of o.history; track $index) {
                <li><span class="muted small">{{ h.created_at | date: 'dd/MM/yy HH:mm' }}</span> <strong>{{ labels[h.to_status] ?? h.to_status }}</strong>@if (h.note) { — {{ h.note }} }</li>
              }
            </ul>
          </section>
        </div>
        <div class="col">
          <section class="card card-pad">
            <h3>Statut</h3>
            @if (next().length) {
              <div class="field"><label for="ns">Passer à</label>
                <select id="ns" class="select" [(ngModel)]="newStatus">@for (s of next(); track s) { <option [value]="s">{{ labels[s] }}</option> }</select></div>
              <div class="field"><label for="nn">Note (optionnelle)</label><input id="nn" class="input" [(ngModel)]="note" /></div>
              <button class="btn btn-block" (click)="changeStatus()" [disabled]="!newStatus || busy()">Mettre à jour</button>
              <p class="hint">Annuler une commande remet automatiquement les quantités en stock. Une commande livrée en paiement à la livraison passe en « Payé ».</p>
            } @else { <p class="muted small">Statut final — aucune transition possible.</p> }
          </section>
          <section class="card card-pad">
            <h3>Client</h3>
            <p>{{ o.customer_name }}@if (o.company_name) { <br /><strong>{{ o.company_name }}</strong> }@if (o.tax_id) { <br /><span class="muted small">MF : {{ o.tax_id }}</span> }
              <br /><a [href]="'tel:' + o.phone">{{ o.phone }}</a><br /><a [href]="'mailto:' + o.email">{{ o.email }}</a></p>
            @if (o.user_id) { <a class="small" [routerLink]="['/admin/clients', o.user_id]">Voir la fiche client</a> } @else { <span class="muted small">Commande invité</span> }
            <h3 style="margin-top:14px">Livraison</h3>
            <p>{{ o.address_line1 }}@if (o.address_line2) { <br />{{ o.address_line2 }} }<br />{{ o.postal_code }} {{ o.city }}@if (o.governorate) { , {{ o.governorate }} }</p>
            @if (o.notes) { <h3>Note du client</h3><p class="note">{{ o.notes }}</p> }
          </section>
          <section class="card card-pad">
            <h3>Gestion interne</h3>
            <div class="field"><label for="ps">Paiement</label>
              <select id="ps" class="select" [(ngModel)]="payment">@for (s of payStatuses; track s) { <option [value]="s">{{ payLabels[s] }}</option> }</select></div>
            <div class="field"><label for="in">Notes internes (non visibles par le client)</label><textarea id="in" class="textarea" rows="3" [(ngModel)]="internal"></textarea></div>
            <button class="btn btn-light btn-block" (click)="saveInternal()">Enregistrer</button>
          </section>
        </div>
      </div>
    } @else { <div class="spinner"></div> }
  `,
  styles: `
    .head { margin-bottom: 14px; flex-wrap: wrap; h1 { margin: 0; font-size: 1.4rem; } }
    .layout { display: grid; grid-template-columns: 1fr 360px; gap: 16px; align-items: start; }
    .col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
    h3 { font-size: 1rem; }
    .tot { display: grid; grid-template-columns: 1fr auto; gap: 6px 16px; max-width: 360px; margin: 14px 0 0 auto; dd { margin: 0; text-align: end; } }
    .hist { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; }
    .note { white-space: pre-line; background: var(--paper-light); padding: 10px; border-radius: var(--radius); }
    .field { margin-bottom: 10px; }
    @media (max-width: 1000px) { .layout { grid-template-columns: 1fr; } }
  `,
})
export class AdminOrderDetail {
  readonly id = input.required<string>();
  private api = inject(AdminApi);
  private toast = inject(ToastService);
  readonly labels = ORDER_STATUS_FR;
  readonly payLabels = PAYMENT_STATUS_FR;
  readonly groups = PRICE_GROUP_FR;
  readonly payStatuses = Object.keys(PAYMENT_STATUS_FR);
  readonly o = signal<AdminOrder | null>(null);
  readonly busy = signal(false);
  readonly next = computed(() => ORDER_NEXT[this.o()?.status ?? ''] ?? []);
  newStatus = ''; note = ''; payment = ''; internal = '';

  ngOnInit(): void { this.api.order(Number(this.id())).subscribe({ next: (o) => this.set(o), error: (e) => this.toast.error(errorMessage(e)) }); }
  private set(o: AdminOrder): void {
    this.o.set(o);
    this.newStatus = ORDER_NEXT[o.status]?.[0] ?? '';
    this.note = '';
    this.payment = o.payment_status;
    this.internal = o.internal_notes ?? '';
  }
  changeStatus(): void {
    const o = this.o(); if (!o) return;
    if (this.newStatus === 'cancelled' && !confirm('Annuler cette commande ? Le stock réservé sera libéré.')) return;
    this.busy.set(true);
    this.api.orderStatus(o.id, this.newStatus, this.note || undefined).subscribe({
      next: (x) => { this.busy.set(false); this.set(x); this.toast.success('Statut mis à jour'); },
      error: (e) => { this.busy.set(false); this.toast.error(errorMessage(e)); },
    });
  }
  saveInternal(): void {
    const o = this.o(); if (!o) return;
    this.api.updateOrder(o.id, { payment_status: this.payment, internal_notes: this.internal || null }).subscribe({
      next: (x) => { this.set(x); this.toast.success('Enregistré'); }, error: (e) => this.toast.error(errorMessage(e)),
    });
  }
}
