import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AdminProductListItem, Page } from '../../core/models/api.models';
import { AdminApi } from '../../core/services/admin-api';
import { errorMessage, saveBlob } from '../../core/services/api';
import { ToastService } from '../../core/services/toast';
import { Icon } from '../../shared/components/icon';
import { Pagination, StatusBadge } from '../../shared/components/ui';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { PRODUCT_STATUS_FR } from './admin-shared';

@Component({
  selector: 'app-admin-products',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Icon, Pagination, StatusBadge, MoneyPipe],
  template: `
    <div class="row head">
      <h1>Produits</h1><span class="spacer"></span>
      <button class="btn btn-light btn-sm" (click)="export('xlsx')"><app-icon [name]="'download'" [size]="16" /> Export XLSX</button>
      <button class="btn btn-light btn-sm" (click)="export('csv')">CSV</button>
      <a class="btn btn-light btn-sm" routerLink="/admin/import"><app-icon [name]="'upload'" [size]="16" /> Importer</a>
      <a class="btn btn-sm" routerLink="/admin/produits/nouveau"><app-icon [name]="'plus'" [size]="16" /> Nouveau produit</a>
    </div>
    <div class="card filters">
      <input class="input input-sm" placeholder="Rechercher nom, SKU, réf…" [(ngModel)]="q" (keyup.enter)="load(1)" />
      <select class="select input-sm" [(ngModel)]="category" (ngModelChange)="load(1)">
        <option value="">Toutes catégories</option>@for (c of categories(); track c.id) { <option [value]="c.slug">{{ c.name }}</option> }
      </select>
      <select class="select input-sm" [(ngModel)]="status" (ngModelChange)="load(1)">
        <option value="">Brouillon + actif + inactif</option><option value="active">Actifs</option><option value="draft">Brouillons</option><option value="inactive">Inactifs</option><option value="archived">Archivés</option>
      </select>
      <label class="check small"><input type="checkbox" [(ngModel)]="needsReview" (ngModelChange)="load(1)" /> À vérifier</label>
      <label class="check small"><input type="checkbox" [(ngModel)]="lowStock" (ngModelChange)="load(1)" /> Stock faible</label>
      <button class="btn btn-sm" (click)="load(1)">Filtrer</button>
    </div>
    @if (page(); as p) {
      <div class="card table-wrap">
        <table class="table">
          <thead><tr><th></th><th>Produit</th><th>Catégorie</th><th class="num">Prix détail</th><th class="num">Gros</th><th class="num">MOQ</th><th class="num">Stock</th><th>Statut</th><th></th></tr></thead>
          <tbody>
            @for (r of p.items; track r.id) {
              <tr>
                <td class="thumb">@if (r.primary_image) { <img [src]="r.primary_image.url" alt="" /> } @else { <app-icon [name]="'image'" [size]="20" /> }</td>
                <td><a [routerLink]="['/admin/produits', r.id]"><strong>{{ r.name }}</strong></a>
                  <div class="muted small">{{ r.sku }}@if (r.internal_ref) { · {{ r.internal_ref }} }
                    @if (r.needs_review) { <span class="badge b-amber">À vérifier</span> } @if (r.is_featured) { <span class="badge b-green">Vedette</span> }</div></td>
                <td>{{ r.category?.name ?? '—' }}</td>
                <td class="num">@if (r.retail_price !== null) { {{ r.retail_price | money }} } @else { <span class="muted">—</span> }</td>
                <td class="num">@if (r.wholesale_price !== null) { {{ r.wholesale_price | money }} } @else { <span class="muted">—</span> }</td>
                <td class="num">{{ r.moq }}</td>
                <td class="num">@if (r.track_stock) { <span [class.low]="r.is_low_stock">{{ r.stock_quantity }}</span> } @else { ∞ }</td>
                <td><app-status [status]="r.status" [label]="statusFr[r.status]" /></td>
                <td class="num actions">
                  <a class="icon-btn" [routerLink]="['/admin/produits', r.id]" title="Modifier"><app-icon [name]="'edit'" [size]="16" /></a>
                  <a class="icon-btn" [routerLink]="['/produit', r.slug]" target="_blank" title="Voir"><app-icon [name]="'eye'" [size]="16" /></a>
                  <button class="icon-btn" (click)="duplicate(r)" title="Dupliquer"><app-icon [name]="'copy'" [size]="16" /></button>
                  @if (r.status === 'archived') { <button class="icon-btn" (click)="restore(r)" title="Restaurer"><app-icon [name]="'check'" [size]="16" /></button> }
                  @else { <button class="icon-btn" (click)="archive(r)" title="Archiver"><app-icon [name]="'trash'" [size]="16" /></button> }
                </td>
              </tr>
            } @empty { <tr><td colspan="9" class="muted center">Aucun produit.</td></tr> }
          </tbody>
        </table>
      </div>
      <div class="row"><span class="muted small">{{ p.total }} produit(s)</span><span class="spacer"></span><app-pagination [page]="p.page" [pages]="p.pages" (go)="load($event)" /></div>
    } @else { <div class="spinner"></div> }
  `,
  styles: `
    .head { margin-bottom: 14px; flex-wrap: wrap; h1 { margin: 0; } }
    .filters { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; padding: 12px; margin-bottom: 14px; input { max-width: 260px; } select { width: auto; } }
    .thumb { width: 52px; img { width: 44px; height: 44px; object-fit: cover; border-radius: 8px; } color: var(--ink-300); }
    .actions { white-space: nowrap; }
    .low { color: var(--danger-600); font-weight: 700; }
  `,
})
export class AdminProducts {
  private api = inject(AdminApi);
  private toast = inject(ToastService);
  private router = inject(Router);
  readonly statusFr = PRODUCT_STATUS_FR;
  readonly page = signal<Page<AdminProductListItem> | null>(null);
  readonly categories = toSignal(this.api.categories(), { initialValue: [] });
  q = ''; category = ''; status = ''; needsReview = false; lowStock = false;
  private current = 1;

  constructor() { this.load(1); }

  load(n: number): void {
    this.current = n;
    this.api.products({ q: this.q || null, category: this.category || null, status: this.status || null, needs_review: this.needsReview || null, low_stock: this.lowStock || null, page: n })
      .subscribe({ next: (p) => this.page.set(p), error: (e) => this.toast.error(errorMessage(e)) });
  }
  duplicate(r: AdminProductListItem): void {
    this.api.duplicateProduct(r.id).subscribe({ next: (p) => { this.toast.success('Copie créée (brouillon)'); this.router.navigate(['/admin/produits', p.id]); }, error: (e) => this.toast.error(errorMessage(e)) });
  }
  archive(r: AdminProductListItem): void {
    if (!confirm(`Archiver « ${r.name} » ? Il ne sera plus visible en boutique (restaurable).`)) return;
    this.api.archiveProduct(r.id).subscribe({ next: () => { this.toast.success('Produit archivé'); this.load(this.current); }, error: (e) => this.toast.error(errorMessage(e)) });
  }
  restore(r: AdminProductListItem): void {
    this.api.restoreProduct(r.id).subscribe({ next: () => { this.toast.success('Produit restauré'); this.load(this.current); }, error: (e) => this.toast.error(errorMessage(e)) });
  }
  export(fmt: 'csv' | 'xlsx'): void {
    this.api.exportProducts(fmt).subscribe({ next: (b) => saveBlob(b, `produits.${fmt}`), error: (e) => this.toast.error(errorMessage(e)) });
  }
}
