import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Attribute, Category } from '../../core/models/api.models';
import { AdminApi } from '../../core/services/admin-api';
import { errorMessage } from '../../core/services/api';
import { ToastService } from '../../core/services/toast';
import { Icon } from '../../shared/components/icon';
import { nullify } from './admin-shared';

@Component({
  selector: 'app-admin-categories',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, Icon],
  template: `
    <h1>Catégories & attributs</h1>
    <div class="grid2">
      <section class="card card-pad">
        <div class="row"><h3>Catégories</h3><span class="spacer"></span><button class="btn btn-sm" (click)="editCat(null)"><app-icon [name]="'plus'" [size]="16" /> Nouvelle</button></div>
        <table class="table">
          <thead><tr><th>Nom</th><th>Slug</th><th class="num">Produits</th><th class="num">Ordre</th><th>Statut</th><th></th></tr></thead>
          <tbody>
            @for (c of ordered(); track c.id) {
              <tr [class.inactive]="!c.is_active">
                <td [style.padding-inline-start.px]="c.parent_id ? 32 : 12">@if (c.parent_id) { ↳ } <strong>{{ c.name }}</strong></td>
                <td class="muted small">{{ c.slug }}</td><td class="num">{{ c.product_count }}</td><td class="num">{{ c.sort_order }}</td>
                <td>@if (c.is_active) { <span class="badge b-green">Active</span> } @else { <span class="badge">Inactive</span> }</td>
                <td class="num"><button class="icon-btn" (click)="editCat(c)" title="Modifier"><app-icon [name]="'edit'" [size]="16" /></button>
                  <button class="icon-btn" (click)="deleteCat(c)" title="Supprimer"><app-icon [name]="'trash'" [size]="16" /></button></td>
              </tr>
            }
          </tbody>
        </table>
      </section>

      <section class="card card-pad">
        @if (catOpen()) {
          <form [formGroup]="cat" (ngSubmit)="saveCat()" class="stack">
            <h3>{{ cat.value.id ? 'Modifier la catégorie' : 'Nouvelle catégorie' }}</h3>
            <div class="field"><label for="cn">Nom *</label><input id="cn" class="input" formControlName="name" /></div>
            <div class="field"><label for="cs">Slug</label><input id="cs" class="input" formControlName="slug" placeholder="auto" /></div>
            <div class="field"><label for="cp">Catégorie parente</label>
              <select id="cp" class="select" formControlName="parent_id"><option [ngValue]="null">— (niveau principal)</option>
                @for (c of roots(); track c.id) { @if (c.id !== cat.value.id) { <option [ngValue]="c.id">{{ c.name }}</option> } }</select></div>
            <div class="field"><label for="cd">Description</label><textarea id="cd" class="textarea" rows="3" formControlName="description"></textarea></div>
            <div class="form-grid">
              <div class="field"><label for="ci">Icône</label><select id="ci" class="select" formControlName="icon">@for (i of icons; track i) { <option [value]="i">{{ i }}</option> }</select></div>
              <div class="field"><label for="co">Ordre</label><input id="co" class="input" type="number" formControlName="sort_order" /></div>
            </div>
            <div class="field"><label for="st">Titre SEO</label><input id="st" class="input" formControlName="seo_title" /></div>
            <div class="field"><label for="sd">Description SEO</label><input id="sd" class="input" formControlName="seo_description" /></div>
            <label class="check"><input type="checkbox" formControlName="is_active" /> Active (visible en boutique)</label>
            <div class="row"><button class="btn">Enregistrer</button><button type="button" class="btn btn-light" (click)="catOpen.set(false)">Annuler</button></div>
          </form>
        } @else {
          <div class="row"><h3>Attributs produits</h3><span class="spacer"></span><button class="btn btn-sm" (click)="editAttr(null)"><app-icon [name]="'plus'" [size]="16" /> Nouvel attribut</button></div>
          @if (attrOpen()) {
            <form [formGroup]="attr" (ngSubmit)="saveAttr()" class="stack attr-form">
              <div class="form-grid">
                <div class="field"><label for="ac">Code *</label><input id="ac" class="input" formControlName="code" [readonly]="!!attr.value.id" placeholder="grammage" /></div>
                <div class="field"><label for="an">Nom *</label><input id="an" class="input" formControlName="name" /></div>
                <div class="field"><label for="at">Type</label><select id="at" class="select" formControlName="data_type"><option value="text">Texte</option><option value="number">Nombre</option><option value="boolean">Oui / non</option><option value="select">Liste</option></select></div>
                <div class="field"><label for="au">Unité</label><input id="au" class="input" formControlName="unit" placeholder="g/m², µm…" /></div>
                @if (attr.value.data_type === 'select') { <div class="field full"><label for="ao">Options (séparées par des virgules)</label><input id="ao" class="input" formControlName="options" /></div> }
              </div>
              <label class="check"><input type="checkbox" formControlName="is_filterable" /> Utilisable comme filtre</label>
              <div class="row"><button class="btn btn-sm">Enregistrer</button><button type="button" class="btn btn-light btn-sm" (click)="attrOpen.set(false)">Annuler</button></div>
            </form>
          }
          <table class="table">
            <thead><tr><th>Nom</th><th>Code</th><th>Type</th><th></th></tr></thead>
            <tbody>
              @for (a of attributes(); track a.id) {
                <tr><td><strong>{{ a.name }}</strong>@if (a.unit) { <span class="muted"> ({{ a.unit }})</span> }</td><td class="muted small">{{ a.code }}</td><td>{{ a.data_type }}</td>
                  <td class="num"><button class="icon-btn" (click)="editAttr(a)"><app-icon [name]="'edit'" [size]="16" /></button><button class="icon-btn" (click)="deleteAttr(a)"><app-icon [name]="'trash'" [size]="16" /></button></td></tr>
              }
            </tbody>
          </table>
        }
      </section>
    </div>
  `,
  styles: `
    .grid2 { display: grid; grid-template-columns: 1.3fr 1fr; gap: 16px; align-items: start; margin-top: 14px; }
    .inactive { opacity: .6; }
    .attr-form { padding: 12px; background: var(--paper-light); border-radius: var(--radius); margin-bottom: 12px; }
    @media (max-width: 1000px) { .grid2 { grid-template-columns: 1fr; } }
  `,
})
export class AdminCategories {
  private api = inject(AdminApi);
  private fb = inject(FormBuilder);
  private toast = inject(ToastService);
  readonly categories = signal<Category[]>([]);
  readonly attributes = signal<Attribute[]>([]);
  readonly catOpen = signal(false);
  readonly attrOpen = signal(false);
  readonly icons = ['box', 'roll', 'bag', 'food', 'cup', 'plate', 'tape', 'brush', 'factory', 'layers', 'tag'];
  readonly roots = computed(() => this.categories().filter((c) => !c.parent_id));
  readonly ordered = computed(() => this.roots().flatMap((r) => [r, ...this.categories().filter((c) => c.parent_id === r.id)]));

  readonly cat = this.fb.group({
    id: [null as number | null], name: ['', [Validators.required, Validators.minLength(2)]], slug: [''], parent_id: [null as number | null],
    description: [''], icon: ['box'], sort_order: [0], is_active: [true], seo_title: [''], seo_description: [''],
  });
  readonly attr = this.fb.group({
    id: [null as number | null], code: ['', [Validators.required, Validators.pattern(/^[a-z0-9_]+$/)]], name: ['', Validators.required],
    data_type: ['text'], unit: [''], options: [''], is_filterable: [false],
  });

  constructor() { this.load(); }
  load(): void {
    this.api.categories().subscribe((c) => this.categories.set(c));
    this.api.attributes().subscribe((a) => this.attributes.set(a));
  }

  editCat(c: Category | null): void {
    this.cat.reset({ id: null, name: '', slug: '', parent_id: null, description: '', icon: 'box', sort_order: 0, is_active: true, seo_title: '', seo_description: '' });
    if (c) this.cat.patchValue({ ...c, slug: c.slug, description: c.description ?? '', icon: c.icon ?? 'box', seo_title: c.seo_title ?? '', seo_description: c.seo_description ?? '' });
    this.catOpen.set(true);
  }
  saveCat(): void {
    if (this.cat.invalid) { this.cat.markAllAsTouched(); return; }
    const v = nullify(this.cat.getRawValue() as Record<string, unknown>);
    if (!v['id']) delete v['id'];
    this.api.saveCategory(v as Partial<Category>).subscribe({ next: () => { this.toast.success('Catégorie enregistrée'); this.catOpen.set(false); this.load(); }, error: (e) => this.toast.error(errorMessage(e)) });
  }
  deleteCat(c: Category): void {
    const msg = c.product_count ? `« ${c.name} » contient ${c.product_count} produit(s) : elle sera désactivée (pas supprimée). Continuer ?` : `Supprimer la catégorie « ${c.name} » ?`;
    if (!confirm(msg)) return;
    this.api.deleteCategory(c.id).subscribe({ next: () => { this.toast.success('Fait'); this.load(); }, error: (e) => this.toast.error(errorMessage(e)) });
  }

  editAttr(a: Attribute | null): void {
    this.attr.reset({ id: null, code: '', name: '', data_type: 'text', unit: '', options: '', is_filterable: false });
    if (a) this.attr.patchValue({ ...a, unit: a.unit ?? '', options: (a.options ?? []).join(', ') });
    this.attrOpen.set(true);
  }
  saveAttr(): void {
    if (this.attr.invalid) { this.attr.markAllAsTouched(); return; }
    const v = this.attr.getRawValue();
    const payload: Record<string, unknown> = {
      name: v.name, data_type: v.data_type, unit: v.unit || null, is_filterable: v.is_filterable,
      options: v.data_type === 'select' ? String(v.options ?? '').split(',').map((s) => s.trim()).filter(Boolean) : null,
    };
    if (v.id) payload['id'] = v.id; else payload['code'] = v.code;
    this.api.saveAttribute(payload as Partial<Attribute>).subscribe({ next: () => { this.attrOpen.set(false); this.load(); }, error: (e) => this.toast.error(errorMessage(e)) });
  }
  deleteAttr(a: Attribute): void {
    if (!confirm(`Supprimer l'attribut « ${a.name} » et ses valeurs sur tous les produits ?`)) return;
    this.api.deleteAttribute(a.id).subscribe({ next: () => this.load(), error: (e) => this.toast.error(errorMessage(e)) });
  }
}
