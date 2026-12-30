import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Address, AdminCustomer, AdminProductListItem, CustomerPricing, OrderListItem } from '../../core/models/api.models';
import { AdminApi } from '../../core/services/admin-api';
import { errorMessage } from '../../core/services/api';
import { Auth } from '../../core/services/auth';
import { ToastService } from '../../core/services/toast';
import { Icon } from '../../shared/components/icon';
import { StatusBadge } from '../../shared/components/ui';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { BUSINESS_STATUS_FR, ORDER_STATUS_FR, PRICE_GROUP_FR } from './admin-shared';

@Component({
  selector: 'app-admin-customer-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, DatePipe, Icon, StatusBadge, MoneyPipe],
  template: `
    @if (c(); as c) {
      <div class="row head">
        <a routerLink="/admin/clients" class="btn btn-ghost btn-sm">← Clients</a>
        <h1>{{ c.full_name }}</h1>
        @if (!c.is_active) { <span class="badge b-red">Désactivé</span> }
        <span class="spacer"></span><span class="muted small">Inscrit le {{ c.created_at | date: 'dd/MM/yyyy' }} · {{ c.order_count }} commande(s) · {{ c.total_spent | money }}</span>
      </div>
      <div class="layout">
        <div class="col">
          <section class="card card-pad">
            <h3>Compte</h3>
            <div class="form-grid">
              <div class="field"><label for="fn">Nom</label><input id="fn" class="input" [(ngModel)]="edit.full_name" /></div>
              <div class="field"><label for="em">E-mail</label><input id="em" class="input" type="email" [(ngModel)]="edit.email" /></div>
              <div class="field"><label for="ph">Téléphone</label><input id="ph" class="input" [(ngModel)]="edit.phone" /></div>
              <div class="field"><label for="at">Type</label><select id="at" class="select" [(ngModel)]="edit.account_type"><option value="individual">Particulier</option><option value="business">Professionnel</option></select></div>
              @if (auth.isAdmin()) {
                <div class="field"><label for="rl">Rôle</label><select id="rl" class="select" [(ngModel)]="edit.role"><option value="customer">Client</option><option value="staff">Équipe</option><option value="admin">Administrateur</option></select></div>
              }
              <label class="check"><input type="checkbox" [(ngModel)]="edit.is_active" /> Compte actif</label>
            </div>
            <button class="btn btn-sm" (click)="saveAccount()">Enregistrer</button>
          </section>

          <section class="card card-pad">
            <h3>Prix négociés</h3>
            <p class="hint">Prix spécifiques à ce client. Le serveur applique toujours le prix le plus avantageux entre le tarif public, les paliers et ce prix négocié.</p>
            <table class="table compact">
              <thead><tr><th>Produit</th><th class="num">Prix unitaire</th><th class="num">Remise %</th><th class="num">Qté min</th><th>Validité</th><th></th></tr></thead>
              <tbody>
                @for (p of pricing(); track p.id) {
                  <tr [class.inactive]="!p.is_active"><td><strong>{{ p.product.name }}</strong><div class="muted small">{{ p.product.sku }}</div></td>
                    <td class="num">@if (p.unit_price !== null) { {{ p.unit_price | money }} } @else { — }</td>
                    <td class="num">{{ p.discount_percent ?? '—' }}</td><td class="num">{{ p.min_quantity }}</td>
                    <td class="small">{{ p.valid_from ? (p.valid_from | date: 'dd/MM/yy') : '…' }} → {{ p.valid_until ? (p.valid_until | date: 'dd/MM/yy') : '…' }}</td>
                    <td><button class="icon-btn" (click)="deletePricing(p)"><app-icon [name]="'trash'" [size]="16" /></button></td></tr>
                } @empty { <tr><td colspan="6" class="muted small">Aucun prix négocié.</td></tr> }
              </tbody>
            </table>
            <div class="add-price">
              <div class="field grow"><label for="ps">Produit</label>
                <input id="ps" class="input input-sm" placeholder="Rechercher SKU ou nom…" [(ngModel)]="productQuery" (keyup.enter)="searchProducts()" />
                @if (productResults().length) {
                  <div class="results">@for (r of productResults(); track r.id) { <button type="button" (click)="pickProduct(r)">{{ r.sku }} — {{ r.name }}</button> }</div>
                }
                @if (np.product) { <span class="small">Sélectionné : <strong>{{ np.product.name }}</strong></span> }
              </div>
              <div class="field"><label for="pu">Prix unitaire</label><input id="pu" class="input input-sm" type="number" min="0" step="0.001" [(ngModel)]="np.unit_price" /></div>
              <div class="field"><label for="pd">ou Remise %</label><input id="pd" class="input input-sm" type="number" min="0" max="99" [(ngModel)]="np.discount_percent" /></div>
              <div class="field"><label for="pm">Qté min</label><input id="pm" class="input input-sm" type="number" min="1" [(ngModel)]="np.min_quantity" /></div>
              <div class="field"><label for="pf">Du</label><input id="pf" class="input input-sm" type="date" [(ngModel)]="np.valid_from" /></div>
              <div class="field"><label for="pt">Au</label><input id="pt" class="input input-sm" type="date" [(ngModel)]="np.valid_until" /></div>
              <button class="btn btn-sm" (click)="addPricing()" [disabled]="!np.product">Ajouter</button>
            </div>
          </section>

          <section class="card card-pad">
            <div class="row"><h3>Commandes</h3><span class="spacer"></span></div>
            <table class="table"><tbody>
              @for (o of orders(); track o.id) {
                <tr><td><a [routerLink]="['/admin/commandes', o.id]"><strong>{{ o.reference }}</strong></a></td><td>{{ o.created_at | date: 'dd/MM/yy' }}</td>
                  <td><app-status [status]="o.status" [label]="oLabels[o.status]" /></td><td class="num">{{ o.total | money }}</td></tr>
              } @empty { <tr><td class="muted small">Aucune commande.</td></tr> }
            </tbody></table>
          </section>
        </div>

        <div class="col">
          <section class="card card-pad">
            <h3>Compte professionnel</h3>
            @if (c.business_profile; as bp) {
              <p><strong>{{ bp.company_name }}</strong> <app-status [status]="bp.status" [label]="bLabels[bp.status]" /></p>
              <dl class="specs">
                @if (bp.tax_id) { <dt>Matricule fiscal</dt><dd>{{ bp.tax_id }}</dd> }
                @if (bp.activity) { <dt>Activité</dt><dd>{{ bp.activity }}</dd> }
                @if (bp.contact_person) { <dt>Contact</dt><dd>{{ bp.contact_person }}</dd> }
                @if (bp.business_phone) { <dt>Téléphone</dt><dd>{{ bp.business_phone }}</dd> }
                @if (bp.business_email) { <dt>E-mail</dt><dd>{{ bp.business_email }}</dd> }
                @if (bp.address || bp.city) { <dt>Adresse</dt><dd>{{ bp.address }} {{ bp.city }}</dd> }
              </dl>
              <div class="field"><label for="pg">Groupe tarifaire</label>
                <select id="pg" class="select" [(ngModel)]="review.price_group"><option value="wholesale">Gros</option><option value="business">Professionnel</option><option value="retail">Détail</option></select></div>
              <div class="field"><label for="an">Note interne</label><textarea id="an" class="textarea" rows="2" [(ngModel)]="review.admin_notes"></textarea></div>
              <div class="row">
                <button class="btn btn-sm" (click)="reviewBusiness('approved')">Approuver</button>
                <button class="btn btn-light btn-sm" (click)="reviewBusiness('rejected')">Refuser</button>
                @if (bp.status !== 'pending') { <button class="btn btn-ghost btn-sm" (click)="reviewBusiness('pending')">Remettre en attente</button> }
              </div>
              <p class="hint">Seuls les comptes approuvés accèdent aux prix de gros. Vérifiez le matricule fiscal avant approbation.</p>
            } @else { <p class="muted small">Pas de profil professionnel.</p> }
          </section>
          <section class="card card-pad">
            <h3>Adresses</h3>
            @for (a of addresses(); track a.id) { <p class="small addr"><strong>{{ a.label || a.full_name }}</strong>@if (a.is_default) { (défaut) }<br />{{ a.line1 }}, {{ a.postal_code }} {{ a.city }}<br />{{ a.phone }}</p> }
            @empty { <p class="muted small">Aucune adresse enregistrée.</p> }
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
    .form-grid { margin-bottom: 12px; }
    .compact td, .compact th { padding: 6px; } .inactive { opacity: .55; }
    .add-price { display: flex; flex-wrap: wrap; gap: 10px; align-items: end; margin-top: 12px; padding: 12px; background: var(--paper-light); border-radius: var(--radius); .field { width: 120px; } .grow { flex: 1; min-width: 220px; position: relative; } }
    .results { position: absolute; top: 100%; inset-inline: 0; z-index: 5; background: #fff; border: 1px solid var(--ink-200); border-radius: var(--radius); box-shadow: var(--shadow); max-height: 220px; overflow-y: auto;
      button { display: block; width: 100%; text-align: start; padding: 8px 10px; border: 0; background: none; cursor: pointer; font: inherit; font-size: .85rem; } button:hover { background: var(--brand-50); } }
    .specs { display: grid; grid-template-columns: max-content 1fr; gap: 4px 14px; margin: 0 0 12px; font-size: .88rem; dt { color: var(--ink-500); } dd { margin: 0; } }
    .field { margin-bottom: 10px; }
    .addr { border-bottom: 1px solid var(--ink-100); padding-bottom: 8px; }
    @media (max-width: 1000px) { .layout { grid-template-columns: 1fr; } }
  `,
})
export class AdminCustomerDetail {
  readonly id = input.required<string>();
  private api = inject(AdminApi);
  private toast = inject(ToastService);
  readonly auth = inject(Auth);
  readonly groups = PRICE_GROUP_FR;
  readonly bLabels = BUSINESS_STATUS_FR;
  readonly oLabels = ORDER_STATUS_FR;
  readonly c = signal<AdminCustomer | null>(null);
  readonly pricing = signal<CustomerPricing[]>([]);
  readonly orders = signal<OrderListItem[]>([]);
  readonly addresses = signal<Address[]>([]);
  readonly productResults = signal<AdminProductListItem[]>([]);
  edit = { full_name: '', email: '', phone: '', account_type: 'individual', role: 'customer', is_active: true };
  review = { price_group: 'wholesale', admin_notes: '' };
  productQuery = '';
  np: { product: AdminProductListItem | null; unit_price: number | null; discount_percent: number | null; min_quantity: number; valid_from: string; valid_until: string } =
    { product: null, unit_price: null, discount_percent: null, min_quantity: 1, valid_from: '', valid_until: '' };

  private get uid(): number { return Number(this.id()); }

  ngOnInit(): void {
    this.api.customer(this.uid).subscribe({ next: (c) => this.set(c), error: (e) => this.toast.error(errorMessage(e)) });
    this.loadPricing();
    this.api.orders({ user_id: this.uid, page_size: 20 }).subscribe((p) => this.orders.set(p.items));
    this.api.customerAddresses(this.uid).subscribe({ next: (a) => this.addresses.set(a), error: () => undefined });
  }
  private set(c: AdminCustomer): void {
    this.c.set(c);
    this.edit = { full_name: c.full_name, email: c.email, phone: c.phone ?? '', account_type: c.account_type, role: c.role, is_active: c.is_active };
    const bp = c.business_profile;
    this.review = { price_group: bp?.price_group && bp.price_group !== 'retail' ? bp.price_group : 'wholesale', admin_notes: bp?.admin_notes ?? '' };
  }
  private loadPricing(): void { this.api.customerPricing({ user_id: this.uid }).subscribe((p) => this.pricing.set(p)); }

  saveAccount(): void {
    const payload: Record<string, unknown> = { ...this.edit, phone: this.edit.phone || null };
    if (!this.auth.isAdmin()) delete payload['role'];
    if (!this.edit.is_active && this.c()?.is_active && !confirm('Désactiver ce compte ? Le client ne pourra plus se connecter (historique conservé).')) return;
    this.api.updateCustomer(this.uid, payload).subscribe({ next: (c) => { this.set(c); this.toast.success('Compte mis à jour'); }, error: (e) => this.toast.error(errorMessage(e)) });
  }
  reviewBusiness(status: string): void {
    const bp = this.c()?.business_profile; if (!bp) return;
    this.api.reviewBusiness(bp.id, status, this.review.price_group, this.review.admin_notes || undefined).subscribe({
      next: () => { this.toast.success('Compte professionnel mis à jour'); this.api.customer(this.uid).subscribe((c) => this.set(c)); },
      error: (e) => this.toast.error(errorMessage(e)),
    });
  }
  searchProducts(): void {
    if (!this.productQuery.trim()) return;
    this.api.products({ q: this.productQuery.trim(), page_size: 10 }).subscribe((p) => this.productResults.set(p.items));
  }
  pickProduct(p: AdminProductListItem): void { this.np.product = p; this.productResults.set([]); this.productQuery = p.sku; }
  addPricing(): void {
    const n = this.np;
    if (!n.product) return;
    if (n.unit_price === null && n.discount_percent === null) { this.toast.error('Indiquez un prix unitaire ou une remise.'); return; }
    this.api.createCustomerPricing({
      user_id: this.uid, product_id: n.product.id, unit_price: n.unit_price, discount_percent: n.discount_percent || null, min_quantity: n.min_quantity || 1,
      valid_from: n.valid_from || null, valid_until: n.valid_until || null,
    }).subscribe({
      next: () => { this.np = { product: null, unit_price: null, discount_percent: null, min_quantity: 1, valid_from: '', valid_until: '' }; this.productQuery = ''; this.loadPricing(); },
      error: (e) => this.toast.error(errorMessage(e)),
    });
  }
  deletePricing(p: CustomerPricing): void {
    if (!confirm(`Supprimer le prix négocié sur ${p.product.name} ?`)) return;
    this.api.deleteCustomerPricing(p.id).subscribe({ next: () => this.loadPricing(), error: (e) => this.toast.error(errorMessage(e)) });
  }
}
