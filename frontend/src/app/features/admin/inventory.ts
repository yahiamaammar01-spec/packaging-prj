import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { InventoryRow, Movement, Page } from '../../core/models/api.models';
import { AdminApi } from '../../core/services/admin-api';
import { errorMessage } from '../../core/services/api';
import { ToastService } from '../../core/services/toast';
import { Pagination } from '../../shared/components/ui';
import { MOVEMENT_FR } from './admin-shared';

@Component({
  selector: 'app-admin-inventory',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, DatePipe, Pagination],
  template: `
    <h1>Stock</h1>
    <div class="card filters">
      <input class="input input-sm" placeholder="SKU ou nom…" [(ngModel)]="q" (keyup.enter)="load(1)" />
      <label class="check small"><input type="checkbox" [(ngModel)]="lowOnly" (ngModelChange)="load(1)" /> Stock faible uniquement</label>
      <button class="btn btn-sm" (click)="load(1)">Filtrer</button>
    </div>
    <div class="layout">
      @if (page(); as p) {
        <div>
          <div class="card table-wrap">
            <table class="table">
              <thead><tr><th>Produit</th><th class="num">Disponible</th><th class="num">Réservé (commandes)</th><th class="num">Seuil</th><th></th></tr></thead>
              <tbody>
                @for (r of p.items; track r.product_id) {
                  <tr [class.sel]="sel()?.product_id === r.product_id">
                    <td><strong>{{ r.name }}</strong><div class="muted small">{{ r.sku }} @if (!r.track_stock) { · non suivi }</div></td>
                    <td class="num"><span [class.low]="r.is_low_stock">{{ r.stock_quantity }}</span></td>
                    <td class="num">{{ r.reserved }}</td>
                    <td class="num"><input class="input input-sm thr" type="number" min="0" [value]="r.low_stock_threshold ?? ''" (change)="threshold(r, $any($event.target).value)" /></td>
                    <td class="num"><button class="btn btn-light btn-sm" (click)="select(r)">Ajuster</button></td>
                  </tr>
                } @empty { <tr><td colspan="5" class="muted center">Aucun produit.</td></tr> }
              </tbody>
            </table>
          </div>
          <app-pagination [page]="p.page" [pages]="p.pages" (go)="load($event)" />
        </div>
      } @else { <div class="spinner"></div> }

      <aside class="card card-pad side">
        @if (sel(); as r) {
          <h3>{{ r.name }}</h3>
          <p class="muted small">{{ r.sku }} — stock actuel : <strong>{{ r.stock_quantity }}</strong></p>
          <div class="field"><label for="md">Type d'opération</label>
            <select id="md" class="select" [(ngModel)]="mode"><option value="change">Entrée / sortie (+/−)</option><option value="set">Inventaire (fixer la quantité)</option></select></div>
          <div class="field"><label for="qv">{{ mode === 'set' ? 'Nouvelle quantité' : 'Variation (ex. 100 ou −5)' }}</label><input id="qv" class="input" type="number" [(ngModel)]="qty" /></div>
          <div class="field"><label for="rs">Motif</label>
            <select id="rs" class="select" [(ngModel)]="reason">@for (k of reasons; track k) { <option [value]="k">{{ reasonFr[k] }}</option> }</select></div>
          <div class="field"><label for="nt">Note</label><input id="nt" class="input" [(ngModel)]="note" placeholder="Bon de livraison, fournisseur…" /></div>
          <button class="btn btn-block" (click)="adjust()" [disabled]="qty === null || busy()">Valider le mouvement</button>
          <h4>Historique</h4>
          <table class="table compact"><tbody>
            @for (m of movements(); track m.id) {
              <tr><td class="small">{{ m.created_at | date: 'dd/MM/yy HH:mm' }}<div class="muted">{{ reasonFr[m.reason] ?? m.reason }} {{ m.reference ?? '' }}</div>@if (m.note) { <div class="muted">{{ m.note }}</div> }</td>
                <td class="num" [class.pos]="m.change > 0" [class.neg]="m.change < 0">{{ m.change > 0 ? '+' : '' }}{{ m.change }}</td><td class="num muted">{{ m.balance_after }}</td></tr>
            } @empty { <tr><td class="muted small">Aucun mouvement.</td></tr> }
          </tbody></table>
        } @else { <p class="muted">Sélectionnez un produit pour ajuster son stock. Chaque mouvement est historisé.</p> }
      </aside>
    </div>
  `,
  styles: `
    .filters { display: flex; gap: 10px; flex-wrap: wrap; padding: 12px; margin: 14px 0; align-items: center; input { max-width: 280px; } }
    .layout { display: grid; grid-template-columns: 1fr 360px; gap: 16px; align-items: start; }
    .side { position: sticky; top: 16px; .field { margin-bottom: 10px; } h4 { margin: 16px 0 6px; font-size: .9rem; } }
    .thr { width: 80px; margin-inline-start: auto; }
    .low { color: var(--danger-600); font-weight: 700; }
    .sel td { background: var(--brand-50); }
    .compact td { padding: 6px; } .pos { color: var(--brand-700); font-weight: 700; } .neg { color: var(--danger-600); font-weight: 700; }
    @media (max-width: 1000px) { .layout { grid-template-columns: 1fr; } .side { position: static; } }
  `,
})
export class AdminInventory {
  readonly low = input<string>('');
  private api = inject(AdminApi);
  private toast = inject(ToastService);
  readonly reasonFr = MOVEMENT_FR;
  readonly reasons = ['restock', 'manual', 'correction', 'loss'];
  readonly page = signal<Page<InventoryRow> | null>(null);
  readonly sel = signal<InventoryRow | null>(null);
  readonly movements = signal<Movement[]>([]);
  readonly busy = signal(false);
  q = ''; lowOnly = false; mode: 'change' | 'set' = 'change'; qty: number | null = null; reason = 'restock'; note = '';
  private current = 1;

  ngOnInit(): void { this.lowOnly = !!this.low(); this.load(1); }
  load(n: number): void {
    this.current = n;
    this.api.inventory({ q: this.q || null, low_stock: this.lowOnly || null, page: n }).subscribe({ next: (p) => this.page.set(p), error: (e) => this.toast.error(errorMessage(e)) });
  }
  select(r: InventoryRow): void {
    this.sel.set(r);
    this.qty = null; this.note = '';
    this.api.movements({ product_id: r.product_id, page_size: 30 }).subscribe((p) => this.movements.set(p.items));
  }
  adjust(): void {
    const r = this.sel(); if (!r || this.qty === null) return;
    if (this.mode === 'set' && !confirm(`Fixer le stock de ${r.name} à ${this.qty} ?`)) return;
    this.busy.set(true);
    const body = { product_id: r.product_id, reason: this.reason, note: this.note || null, ...(this.mode === 'set' ? { set_to: this.qty } : { change: this.qty }) };
    this.api.adjustStock(body).subscribe({
      next: (m) => {
        this.busy.set(false);
        this.toast.success(`Stock : ${m.balance_after}`);
        const updated = { ...r, stock_quantity: m.balance_after };
        this.sel.set(updated);
        this.select(updated);
        this.load(this.current);
      },
      error: (e) => { this.busy.set(false); this.toast.error(errorMessage(e)); },
    });
  }
  threshold(r: InventoryRow, raw: string): void {
    this.api.setThreshold(r.product_id, raw === '' ? null : Number(raw)).subscribe({ next: () => this.load(this.current), error: (e) => this.toast.error(errorMessage(e)) });
  }
}
