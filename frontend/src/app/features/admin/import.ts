import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe, JsonPipe, KeyValuePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ImportJob, ImportRow } from '../../core/models/api.models';
import { AdminApi } from '../../core/services/admin-api';
import { errorMessage, saveBlob } from '../../core/services/api';
import { ToastService } from '../../core/services/toast';
import { Icon } from '../../shared/components/icon';

const ACTION_FR: Record<string, string> = { create: 'Création', update: 'Mise à jour', unchanged: 'Inchangé', skip: 'Ignoré', error: 'Erreur' };

@Component({
  selector: 'app-admin-import',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, DatePipe, JsonPipe, KeyValuePipe, Icon],
  template: `
    <h1>Import / export du catalogue</h1>
    <div class="steps"><span [class.on]="step() >= 1">1. Fichier</span><span [class.on]="step() >= 2">2. Aperçu & validation</span><span [class.on]="step() >= 3">3. Rapport</span></div>

    @if (step() === 1) {
      <div class="grid2">
        <section class="card card-pad stack">
          <h3>Importer des produits</h3>
          <label class="drop" [class.has]="file()">
            <app-icon [name]="'upload'" [size]="28" />
            <span>{{ file()?.name ?? 'Choisir un fichier CSV, XLSX ou JSON' }}</span>
            <input type="file" accept=".csv,.xlsx,.json" hidden (change)="pick($event)" />
          </label>
          <div class="field"><label for="md">Mode</label>
            <select id="md" class="select" [(ngModel)]="mode">
              <option value="upsert">Créer et mettre à jour (par SKU)</option>
              <option value="create_only">Créer uniquement (SKU existants ignorés)</option>
              <option value="update_only">Mettre à jour uniquement (nouveaux SKU ignorés)</option>
            </select></div>
          <label class="check"><input type="checkbox" [(ngModel)]="createCats" /> Créer les catégories manquantes</label>
          <p class="hint">Rien n'est écrit à cette étape : le serveur analyse le fichier et vous montre exactement ce qui changera. Une cellule vide ne remplace jamais une valeur existante. Un produit sans prix est importé en brouillon « à vérifier ».</p>
          <button class="btn" (click)="preview()" [disabled]="!file() || busy()">{{ busy() ? 'Analyse…' : 'Analyser le fichier' }}</button>
        </section>
        <section class="card card-pad stack">
          <h3>Modèles & export</h3>
          <div class="row"><button class="btn btn-light btn-sm" (click)="template('xlsx')"><app-icon [name]="'download'" [size]="16" /> Modèle XLSX</button>
            <button class="btn btn-light btn-sm" (click)="template('csv')">Modèle CSV</button></div>
          <div class="row"><button class="btn btn-light btn-sm" (click)="exportAll('xlsx')"><app-icon [name]="'download'" [size]="16" /> Exporter le catalogue XLSX</button>
            <button class="btn btn-light btn-sm" (click)="exportAll('csv')">CSV</button></div>
          <p class="hint">Astuce : exportez le catalogue, modifiez-le dans Excel puis réimportez-le en mode « mise à jour » pour des modifications en masse.</p>
          <h3>Imports récents</h3>
          <table class="table compact"><tbody>
            @for (j of jobs(); track j.id) { <tr><td>{{ j.filename }}<div class="muted small">{{ j.created_at | date: 'dd/MM/yy HH:mm' }}</div></td><td>{{ j.status === 'applied' ? 'Appliqué' : j.status === 'cancelled' ? 'Annulé' : 'Aperçu' }}</td>
              <td class="small muted">@if (j.summary) { @for (s of j.summary | keyvalue; track s.key) { {{ s.key }}: {{ s.value }} } }</td></tr> }
            @empty { <tr><td class="muted small">Aucun import.</td></tr> }
          </tbody></table>
        </section>
      </div>
    }

    @if (step() === 2 && job(); as j) {
      <section class="card card-pad">
        <div class="row"><h3>Aperçu — {{ j.filename }}</h3><span class="spacer"></span>
          @for (c of counts(); track c[0]) { <span class="badge {{ badge[c[0]] }}">{{ actionFr[c[0]] ?? c[0] }} : {{ c[1] }}</span> }</div>
        @if (j.column_mapping; as cm) {
          <details class="mapping"><summary>Correspondance des colonnes ({{ (cm.mapped | keyvalue).length }} reconnues, {{ cm.unmapped.length }} ignorées)</summary>
            <div class="small">@for (m of cm.mapped | keyvalue; track m.key) { <span class="map">{{ m.key }} → <strong>{{ m.value }}</strong></span> }</div>
            @if (cm.unmapped.length) { <p class="small muted">Colonnes ignorées : {{ cm.unmapped.join(', ') }}</p> }
            @for (n of cm.sheet_notes; track n) { <p class="small muted">{{ n }}</p> }
          </details>
        }
        <div class="row filt">
          @for (f of filters; track f) { <button class="btn btn-sm" [class.btn-light]="filter() !== f" (click)="filter.set(f)">{{ f === 'all' ? 'Tout' : actionFr[f] }}</button> }
        </div>
        <div class="table-wrap"><table class="table compact">
          <thead><tr><th>Ligne</th><th>SKU</th><th>Nom</th><th>Action</th><th>Détails</th></tr></thead>
          <tbody>
            @for (r of visibleRows(); track r.row) {
              <tr [class.err]="r.action === 'error'">
                <td>{{ r.row }}</td><td><strong>{{ r.sku ?? '—' }}</strong></td><td>{{ r.name ?? '—' }}</td>
                <td><span class="badge {{ badge[r.action] }}">{{ actionFr[r.action] }}</span></td>
                <td class="small">
                  @for (e of r.errors; track e) { <div class="e">✕ {{ e }}</div> }
                  @for (w of r.warnings; track w) { <div class="w">⚠ {{ w }}</div> }
                  @if (r.needs_review.length) { <div class="w">À vérifier : {{ r.needs_review.join(', ') }}</div> }
                  @if (r.suggested_category) { <div class="muted">Catégorie suggérée : {{ r.suggested_category }}</div> }
                  @for (c of r.changes | keyvalue; track c.key) { <div><strong>{{ c.key }}</strong> : <span class="old">{{ c.value[0] ?? '∅' }}</span> → <span class="new">{{ c.value[1] }}</span></div> }
                </td>
              </tr>
            }
          </tbody>
        </table></div>
        @if (rows().length > visibleRows().length) { <p class="muted small">{{ visibleRows().length }} lignes affichées sur {{ rows().length }}.</p> }
        <div class="confirm">
          <p><strong>{{ (j.summary?.['create'] ?? 0) }}</strong> produit(s) seront créés et <strong>{{ (j.summary?.['update'] ?? 0) }}</strong> mis à jour.
            Les lignes en erreur ou ignorées ne seront pas importées.</p>
          <div class="row">
            <button class="btn btn-light" (click)="cancel()">Annuler l'import</button>
            <button class="btn" (click)="apply()" [disabled]="busy() || !((j.summary?.['create'] ?? 0) + (j.summary?.['update'] ?? 0))">Confirmer et importer</button>
          </div>
        </div>
      </section>
    }

    @if (step() === 3 && job(); as j) {
      <section class="card card-pad stack">
        <h3>Import terminé</h3>
        @if (j.report; as rep) {
          <div class="row">@for (c of rep.counts | keyvalue; track c.key) { <span class="badge b-green">{{ c.key }} : {{ c.value }}</span> }</div>
          @if (rep.failed.length) {
            <h4>Lignes en échec</h4>
            <table class="table compact"><tbody>@for (f of rep.failed; track f.row) { <tr><td>Ligne {{ f.row }}</td><td>{{ f.sku }}</td><td class="small">{{ f.errors.join(' · ') }}</td></tr> }</tbody></table>
          }
          <details><summary class="small">Rapport complet (JSON)</summary><pre>{{ rep | json }}</pre></details>
        }
        <div class="row"><a class="btn" routerLink="/admin/produits" [queryParams]="{ }">Voir les produits</a><button class="btn btn-light" (click)="reset()">Nouvel import</button></div>
      </section>
    }
  `,
  styles: `
    .steps { display: flex; gap: 8px; margin: 10px 0 18px; span { padding: 6px 14px; border-radius: 999px; background: var(--ink-100); color: var(--ink-500); font-size: .85rem; font-weight: 600; } .on { background: var(--brand-600); color: #fff; } }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; }
    .drop { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 32px; border: 2px dashed var(--ink-200); border-radius: var(--radius-lg); cursor: pointer; color: var(--ink-600); text-align: center; }
    .drop:hover, .drop.has { border-color: var(--brand-500); background: var(--brand-50); }
    .mapping { margin: 12px 0; summary { cursor: pointer; font-weight: 600; } .map { display: inline-block; margin: 4px 10px 4px 0; padding: 2px 8px; background: var(--paper-light); border-radius: 6px; } }
    .filt { margin: 12px 0; }
    .compact td, .compact th { padding: 6px 8px; vertical-align: top; }
    .err td { background: #fff5f5; }
    .e { color: var(--danger-600); } .w { color: var(--copper-700); } .old { text-decoration: line-through; color: var(--ink-500); } .new { color: var(--brand-700); font-weight: 600; }
    .confirm { margin-top: 16px; padding: 16px; border-radius: var(--radius); background: var(--paper); }
    pre { max-height: 300px; overflow: auto; font-size: .75rem; background: var(--paper-light); padding: 10px; border-radius: var(--radius); }
    @media (max-width: 1000px) { .grid2 { grid-template-columns: 1fr; } }
  `,
})
export class AdminImport {
  private api = inject(AdminApi);
  private toast = inject(ToastService);
  readonly actionFr = ACTION_FR;
  readonly badge: Record<string, string> = { create: 'b-green', update: 'b-blue', unchanged: '', skip: 'b-amber', error: 'b-red' };
  readonly filters = ['all', 'create', 'update', 'error', 'skip', 'unchanged'];
  readonly step = signal(1);
  readonly file = signal<File | null>(null);
  readonly job = signal<ImportJob | null>(null);
  readonly jobs = signal<ImportJob[]>([]);
  readonly busy = signal(false);
  readonly filter = signal('all');
  readonly rows = computed<ImportRow[]>(() => this.job()?.rows ?? []);
  readonly visibleRows = computed(() => (this.filter() === 'all' ? this.rows() : this.rows().filter((r) => r.action === this.filter())).slice(0, 500));
  readonly counts = computed(() => Object.entries(this.job()?.summary ?? {}).filter(([, v]) => v > 0));
  mode = 'upsert';
  createCats = false;

  constructor() { this.loadJobs(); }
  loadJobs(): void { this.api.importJobs().subscribe({ next: (p) => this.jobs.set(p.items), error: () => undefined }); }
  pick(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    this.file.set(input.files?.[0] ?? null);
    input.value = '';
  }
  preview(): void {
    const f = this.file(); if (!f) return;
    this.busy.set(true);
    this.api.importPreview(f, this.mode, this.createCats).subscribe({
      next: (j) => { this.busy.set(false); this.job.set(j); this.filter.set(j.summary?.['error'] ? 'error' : 'all'); this.step.set(2); },
      error: (e) => { this.busy.set(false); this.toast.error(errorMessage(e)); },
    });
  }
  apply(): void {
    const j = this.job(); if (!j) return;
    const s = j.summary ?? {};
    if (!confirm(`Confirmer l'import : ${s['create'] ?? 0} création(s), ${s['update'] ?? 0} mise(s) à jour ? Une sauvegarde de la base est recommandée avant un import volumineux.`)) return;
    this.busy.set(true);
    this.api.importApply(j.id, this.mode).subscribe({
      next: (r) => { this.busy.set(false); this.job.set(r); this.step.set(3); this.loadJobs(); },
      error: (e) => { this.busy.set(false); this.toast.error(errorMessage(e)); },
    });
  }
  cancel(): void {
    const j = this.job(); if (!j) return;
    this.api.importCancel(j.id).subscribe({ next: () => this.reset(), error: (e) => this.toast.error(errorMessage(e)) });
  }
  reset(): void { this.job.set(null); this.file.set(null); this.step.set(1); this.loadJobs(); }
  template(fmt: 'csv' | 'xlsx'): void { this.api.importTemplate(fmt).subscribe({ next: (b) => saveBlob(b, `modele-import-produits.${fmt}`), error: (e) => this.toast.error(errorMessage(e)) }); }
  exportAll(fmt: 'csv' | 'xlsx'): void { this.api.exportProducts(fmt).subscribe({ next: (b) => saveBlob(b, `catalogue.${fmt}`), error: (e) => this.toast.error(errorMessage(e)) }); }
}
