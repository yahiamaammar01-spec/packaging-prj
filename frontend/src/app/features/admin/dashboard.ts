import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AdminApi } from '../../core/services/admin-api';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { StatusBadge } from '../../shared/components/ui';
import { ORDER_STATUS_FR } from './admin-shared';

@Component({
  selector: 'app-admin-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DatePipe, MoneyPipe, StatusBadge],
  template: `
    <h1>Tableau de bord</h1>
    @if (d(); as d) {
      <div class="kpis">
        <a class="kpi" routerLink="/admin/commandes"><span>Chiffre d'affaires (30 j)</span><strong>{{ d.revenue_30d | money }}</strong><em>Total : {{ d.revenue_total | money }}</em></a>
        <a class="kpi" routerLink="/admin/commandes" [queryParams]="{ status: 'pending' }"><span>Commandes en attente</span><strong>{{ d.orders_pending }}</strong><em>{{ d.orders_total }} au total</em></a>
        <a class="kpi" routerLink="/admin/devis"><span>Devis à traiter</span><strong>{{ d.quotations_pending }}</strong><em>&nbsp;</em></a>
        <a class="kpi" routerLink="/admin/clients" [queryParams]="{ business_status: 'pending' }"><span>Pros à valider</span><strong>{{ d.business_pending }}</strong><em>{{ d.business_customers }} comptes pros · {{ d.customers_total }} clients</em></a>
        <a class="kpi" routerLink="/admin/produits"><span>Produits actifs</span><strong>{{ d.products_active }}</strong><em>{{ d.products_total }} au total</em></a>
        <a class="kpi warn" routerLink="/admin/stock" [queryParams]="{ low: 1 }"><span>Stock faible</span><strong>{{ d.low_stock_count }}</strong><em>produits sous le seuil</em></a>
      </div>

      <div class="grid2">
        <section class="card card-pad">
          <h3>Ventes — 30 derniers jours</h3>
          @if (maxRevenue() > 0) {
            <div class="chart" role="img" aria-label="Chiffre d'affaires par jour">
              @for (s of d.sales_by_day; track s.date) {
                <div class="bar" [style.height.%]="(s.revenue / maxRevenue()) * 100" [title]="(s.date | date: 'dd/MM') + ' : ' + s.orders + ' cmd'"></div>
              }
            </div>
            <div class="axis muted small"><span>{{ d.sales_by_day[0]?.date | date: 'dd/MM' }}</span><span>{{ d.sales_by_day[d.sales_by_day.length - 1]?.date | date: 'dd/MM' }}</span></div>
          } @else { <p class="muted">Aucune vente sur la période.</p> }
        </section>
        <section class="card card-pad">
          <h3>Commandes par statut</h3>
          @for (e of statusEntries(); track e[0]) {
            <div class="srow"><span>{{ labels[e[0]] ?? e[0] }}</span><span class="track"><span [style.width.%]="(e[1] / maxStatus()) * 100"></span></span><strong>{{ e[1] }}</strong></div>
          } @empty { <p class="muted">Aucune commande.</p> }
        </section>
      </div>

      <div class="grid2">
        <section class="card card-pad">
          <div class="row"><h3>Dernières commandes</h3><span class="spacer"></span><a routerLink="/admin/commandes" class="small">Tout voir</a></div>
          <table class="table">
            <tbody>
              @for (o of d.recent_orders; track o.id) {
                <tr><td><a [routerLink]="['/admin/commandes', o.id]"><strong>{{ o.reference }}</strong></a><div class="muted small">{{ o.customer_name }}</div></td>
                  <td>{{ o.created_at | date: 'dd/MM HH:mm' }}</td><td><app-status [status]="o.status" [label]="labels[o.status]" /></td><td class="num">{{ o.total | money }}</td></tr>
              } @empty { <tr><td class="muted">Aucune commande.</td></tr> }
            </tbody>
          </table>
        </section>
        <section class="card card-pad">
          <h3>Meilleures ventes</h3>
          <table class="table">
            <tbody>
              @for (p of d.top_products; track p.name) { <tr><td>{{ p.name }}</td><td class="num">{{ p.quantity }} u.</td><td class="num">{{ p.revenue | money }}</td></tr> }
              @empty { <tr><td class="muted">Pas encore de données.</td></tr> }
            </tbody>
          </table>
          @if (d.low_stock.length) {
            <h3 style="margin-top:18px">Alertes stock</h3>
            <table class="table"><tbody>
              @for (p of d.low_stock; track p.id) { <tr><td>{{ p.name }}<div class="muted small">{{ p.sku }}</div></td><td class="num"><span class="badge b-red">{{ p.stock_quantity }}</span> / {{ p.low_stock_threshold }}</td></tr> }
            </tbody></table>
          }
        </section>
      </div>
    } @else { <div class="spinner"></div> }
  `,
  styles: `
    .kpis { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 14px; margin: 16px 0 20px; }
    .kpi { background: #fff; border: 1px solid var(--ink-200); border-radius: var(--radius-lg); padding: 16px; display: flex; flex-direction: column; gap: 4px; color: var(--ink-900); }
    .kpi:hover { border-color: var(--brand-300); box-shadow: var(--shadow); }
    .kpi span { font-size: .8rem; color: var(--ink-500); font-weight: 600; } .kpi strong { font: 800 1.6rem var(--font-display); } .kpi em { font-style: normal; font-size: .78rem; color: var(--ink-500); }
    .kpi.warn strong { color: var(--danger-600); }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 16px; }
    .chart { display: flex; align-items: flex-end; gap: 3px; height: 180px; padding-top: 10px; }
    .bar { flex: 1; min-height: 2px; background: var(--brand-500); border-radius: 3px 3px 0 0; } .bar:hover { background: var(--brand-700); }
    .axis { display: flex; justify-content: space-between; margin-top: 6px; }
    .srow { display: grid; grid-template-columns: 130px 1fr 40px; gap: 10px; align-items: center; padding: 6px 0; font-size: .88rem; }
    .track { height: 8px; background: var(--ink-100); border-radius: 4px; overflow: hidden; span { display: block; height: 100%; background: var(--brand-500); } }
    strong { text-align: end; }
    @media (max-width: 1000px) { .grid2 { grid-template-columns: 1fr; } }
  `,
})
export class AdminDashboard {
  private api = inject(AdminApi);
  readonly labels = ORDER_STATUS_FR;
  readonly d = toSignal(this.api.dashboard());
  readonly maxRevenue = computed(() => Math.max(0, ...(this.d()?.sales_by_day.map((s) => s.revenue) ?? [0])));
  readonly statusEntries = computed(() => Object.entries(this.d()?.orders_by_status ?? {}));
  readonly maxStatus = computed(() => Math.max(1, ...this.statusEntries().map((e) => e[1])));
}
