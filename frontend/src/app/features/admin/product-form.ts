import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { forkJoin, Observable, of, switchMap } from 'rxjs';
import { AdminProductDetail, Attribute, ProductImage, Tier, Unit, Variant } from '../../core/models/api.models';
import { AdminApi } from '../../core/services/admin-api';
import { errorMessage } from '../../core/services/api';
import { ToastService } from '../../core/services/toast';
import { Icon } from '../../shared/components/icon';
import { StatusBadge } from '../../shared/components/ui';
import { PRICE_GROUP_FR, PRODUCT_STATUS_FR, nullify } from './admin-shared';

@Component({
  selector: 'app-admin-product-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, Icon, StatusBadge],
  templateUrl: './product-form.html',
  styleUrl: './product-form.scss',
})
export class AdminProductForm {
  readonly id = input<string>();
  private api = inject(AdminApi);
  private fb = inject(FormBuilder);
  private toast = inject(ToastService);
  private router = inject(Router);

  readonly statusFr = PRODUCT_STATUS_FR;
  readonly groupFr = PRICE_GROUP_FR;
  readonly categories = toSignal(this.api.categories(), { initialValue: [] });
  readonly attributes = toSignal(this.api.attributes(), { initialValue: [] as Attribute[] });
  readonly topCategories = computed(() => this.categories().filter((c) => !c.parent_id));
  readonly product = signal<AdminProductDetail | null>(null);
  readonly images = signal<ProductImage[]>([]);
  readonly variants = signal<Variant[]>([]);
  readonly saving = signal(false);
  readonly loading = signal(false);
  readonly isNew = computed(() => !this.id() || this.id() === 'nouveau');

  readonly form = this.fb.group({
    // Nothing is mandatory: the server fills blanks (generated SKU, placeholder name flagged "à vérifier", defaults).
    name: [''],
    sku: [''],
    slug: [''],
    internal_ref: [''],
    short_description: [''],
    description: [''],
    category_id: [null as number | null],
    subcategory_id: [null as number | null],
    material: [''], color: [''], packaging_type: [''], available_sizes: [''],
    length: [null as number | null], width: [null as number | null], height: [null as number | null], dimension_unit: ['cm'],
    thickness: [null as number | null], thickness_unit: ['µm'], weight: [null as number | null], weight_unit: ['kg'],
    base_unit_label: ['unité'],
    moq: [1 as number | null, Validators.min(1)],
    order_step: [1 as number | null, Validators.min(1)],
    retail_price: [null as number | null, Validators.min(0)],
    wholesale_price: [null as number | null, Validators.min(0)],
    discount_price: [null as number | null, Validators.min(0)],
    track_stock: [true], stock_quantity: [0, Validators.min(0)], low_stock_threshold: [null as number | null], allow_backorder: [false],
    status: ['draft'],
    is_featured: [false], is_best_seller: [false], is_new: [false], is_customizable: [false],
    seo_title: [''], seo_description: [''], search_keywords: [''],
    needs_review: [false], review_notes: [''],
  });
  readonly tiers = this.fb.array<FormGroup>([]);
  readonly units = this.fb.array<FormGroup>([]);
  readonly attrValues = signal<Record<number, string>>({});
  readonly variantForm = this.fb.group({ sku: [''], name: [''], retail_price: [null as number | null], wholesale_price: [null as number | null], stock_quantity: [0] });

  ngOnInit(): void {
    if (!this.isNew()) this.load(Number(this.id()));
    else this.addUnit({ code: 'unite', label: 'Unité', units_per: 1, is_default: true, is_active: true });
  }

  private load(id: number): void {
    this.loading.set(true);
    this.api.product(id).subscribe({
      next: (p) => this.fill(p),
      error: (e) => { this.loading.set(false); this.toast.error(errorMessage(e)); },
    });
  }

  private fill(p: AdminProductDetail): void {
    this.product.set(p);
    this.images.set(p.images);
    this.variants.set(p.variants);
    const v: Record<string, unknown> = {};
    for (const k of Object.keys(this.form.controls)) v[k] = (p as unknown as Record<string, unknown>)[k] ?? (typeof this.form.get(k)?.value === 'string' ? '' : null);
    v['available_sizes'] = (p.available_sizes ?? []).join(', ');
    this.form.patchValue(v);
    this.tiers.clear();
    p.pricing_tiers.forEach((t) => this.addTier(t));
    this.units.clear();
    p.units.forEach((u) => this.addUnit(u));
    this.attrValues.set(Object.fromEntries(p.attribute_values.map((a) => [a.attribute_id, a.value])));
    this.form.markAsPristine();
    this.loading.set(false);
  }

  subcategories() {
    const parent = this.form.value.category_id;
    return this.categories().filter((c) => parent && c.parent_id === Number(parent));
  }

  // ---- tiers ----
  addTier(t?: Partial<Tier>): void {
    this.tiers.push(this.fb.group({
      id: [t?.id ?? null], price_group: [t?.price_group ?? 'all'],
      min_quantity: [t?.min_quantity ?? null, Validators.min(1)],
      max_quantity: [t?.max_quantity ?? null, Validators.min(1)], unit_price: [t?.unit_price ?? null, Validators.min(0)],
    }));
  }
  removeTier(i: number): void { this.tiers.removeAt(i); this.tiers.markAsDirty(); }

  // ---- units ----
  addUnit(u?: Partial<Unit>): void {
    this.units.push(this.fb.group({
      id: [u?.id ?? null], code: [u?.code ?? ''], label: [u?.label ?? ''],
      units_per: [u?.units_per ?? 1, Validators.min(1)], is_default: [u?.is_default ?? false], is_active: [u?.is_active ?? true],
    }));
  }
  removeUnit(i: number): void {
    const g = this.units.at(i);
    const unitId = g.value.id as number | null;
    const p = this.product();
    if (unitId && p) {
      if (!confirm('Supprimer ce conditionnement ?')) return;
      this.api.deleteUnit(p.id, unitId).subscribe({ next: () => this.units.removeAt(i), error: (e) => this.toast.error(errorMessage(e)) });
    } else this.units.removeAt(i);
  }

  setAttr(id: number, value: string): void {
    this.attrValues.set({ ...this.attrValues(), [id]: value });
    this.form.markAsDirty();
  }

  // ---- save ----
  private payload(): Record<string, unknown> {
    const v = nullify(this.form.getRawValue() as Record<string, unknown>);
    v['available_sizes'] = String(this.form.value.available_sizes ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    if (!(v['available_sizes'] as string[]).length) v['available_sizes'] = null;
    for (const k of ['category_id', 'subcategory_id']) v[k] = v[k] ? Number(v[k]) : null;
    // Blank "must-have" fields are left out: the server keeps the current value or applies its default.
    for (const k of ['name', 'sku', 'moq', 'order_step', 'dimension_unit', 'thickness_unit', 'weight_unit', 'base_unit_label']) if (v[k] === null) delete v[k];
    if (v['stock_quantity'] === null) v['stock_quantity'] = 0;
    if (v['slug'] === null) delete v['slug'];
    // Existing products: stock only changes through inventory movements (audited), never via the product form.
    if (this.product()) delete v['stock_quantity'];
    return v;
  }
  /** A tier row without a price means nothing: it is skipped instead of blocking the save. Empty min = 1. */
  private tierPayload(): Tier[] {
    return this.tiers.getRawValue()
      .filter((t) => t['unit_price'] !== null && t['unit_price'] !== '')
      .map((t) => ({ price_group: t['price_group'], min_quantity: t['min_quantity'] ? Number(t['min_quantity']) : 1, max_quantity: t['max_quantity'] ? Number(t['max_quantity']) : null, unit_price: Number(t['unit_price']) }));
  }
  /** Units: blanks are completed by the server (code from the label, label "Unité"). */
  private unitPayload(u: Record<string, unknown>): Record<string, unknown> {
    const out = nullify({ ...u });
    if (!out['units_per']) out['units_per'] = 1;
    return out;
  }
  private attrPayload() {
    return Object.entries(this.attrValues()).filter(([, v]) => v !== '' && v !== null && v !== undefined).map(([k, v]) => ({ attribute_id: Number(k), value: String(v) }));
  }

  save(publish = false): void {
    if (publish) this.form.patchValue({ status: 'active' });
    if (this.form.invalid || this.tiers.invalid || this.units.invalid) {
      this.form.markAllAsTouched(); this.tiers.markAllAsTouched(); this.units.markAllAsTouched();
      this.toast.error('Formulaire incomplet : vérifiez les champs en rouge.');
      return;
    }
    this.saving.set(true);
    const body = this.payload();
    const p = this.product();
    let req: Observable<unknown>;
    if (!p) {
      req = this.api.createProduct({ ...body, pricing_tiers: this.tierPayload(), units: this.units.getRawValue().map(({ id, ...u }) => this.unitPayload(u)), attributes: this.attrPayload() });
    } else {
      const unitOps = this.units.getRawValue().map((u) => {
        const { id, code, ...rest } = this.unitPayload(u) as unknown as Unit & { id: number | null };
        return id ? this.api.updateUnit(p.id, id, rest) : this.api.createUnit(p.id, { code, ...rest } as Unit);
      });
      req = this.api.updateProduct(p.id, body).pipe(
        switchMap(() => forkJoin([this.api.replaceTiers(p.id, this.tierPayload()), this.api.setAttributes(p.id, this.attrPayload()), ...(unitOps.length ? unitOps : [of(null)])])),
      );
    }
    // A single subscription: creating twice would duplicate the product.
    req.pipe(switchMap((res) => (p ? this.api.product(p.id) : of(res as AdminProductDetail)))).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.toast.success('Produit enregistré');
        if (p) this.fill(res);
        else this.router.navigate(['/admin/produits', res.id]);
      },
      error: (e) => { this.saving.set(false); this.toast.error(errorMessage(e)); },
    });
  }

  // ---- images ----
  upload(ev: Event): void {
    const p = this.product(); if (!p) return;
    const input = ev.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length) return;
    this.api.uploadImages(p.id, files).subscribe({ next: () => this.reloadImages(), error: (e) => this.toast.error(errorMessage(e)) });
  }
  replace(img: ProductImage, ev: Event): void {
    const p = this.product(); if (!p) return;
    const f = (ev.target as HTMLInputElement).files?.[0];
    if (!f) return;
    this.api.replaceImage(p.id, img.id, f).subscribe({ next: () => this.reloadImages(), error: (e) => this.toast.error(errorMessage(e)) });
  }
  primary(img: ProductImage): void {
    const p = this.product(); if (!p) return;
    this.api.updateImage(p.id, img.id, { is_primary: true }).subscribe({ next: () => this.reloadImages(), error: (e) => this.toast.error(errorMessage(e)) });
  }
  alt(img: ProductImage, alt_text: string): void {
    const p = this.product(); if (!p || alt_text === (img.alt_text ?? '')) return;
    this.api.updateImage(p.id, img.id, { alt_text }).subscribe({ error: (e) => this.toast.error(errorMessage(e)) });
  }
  move(i: number, dir: -1 | 1): void {
    const p = this.product(); if (!p) return;
    const list = [...this.images()];
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    this.images.set(list);
    this.api.reorderImages(p.id, list.map((x) => x.id)).subscribe({ next: (l) => this.images.set(l), error: (e) => this.toast.error(errorMessage(e)) });
  }
  removeImage(img: ProductImage): void {
    const p = this.product(); if (!p || !confirm('Supprimer cette image ?')) return;
    this.api.deleteImage(p.id, img.id).subscribe({ next: () => this.reloadImages(), error: (e) => this.toast.error(errorMessage(e)) });
  }
  private reloadImages(): void {
    const p = this.product(); if (!p) return;
    this.api.product(p.id).subscribe((x) => this.images.set(x.images));
  }

  // ---- variants ----
  addVariant(): void {
    const p = this.product(); if (!p) return;
    this.api.createVariant(p.id, nullify(this.variantForm.getRawValue() as Record<string, unknown>) as Partial<Variant>).subscribe({
      next: (v) => { this.variants.set([...this.variants(), v]); this.variantForm.reset({ stock_quantity: 0 }); },
      error: (e) => this.toast.error(errorMessage(e)),
    });
  }
  saveVariant(v: Variant, field: keyof Variant, raw: string | boolean): void {
    const p = this.product(); if (!p) return;
    let value: unknown = raw;
    if (['retail_price', 'wholesale_price'].includes(field)) value = raw === '' ? null : Number(raw);
    if (field === 'stock_quantity') value = Number(raw);
    this.api.updateVariant(p.id, v.id, { [field]: value }).subscribe({
      next: (nv) => this.variants.set(this.variants().map((x) => (x.id === nv.id ? nv : x))),
      error: (e) => this.toast.error(errorMessage(e)),
    });
  }
  deleteVariant(v: Variant): void {
    const p = this.product(); if (!p || !confirm(`Supprimer la variante ${v.name} ?`)) return;
    this.api.deleteVariant(p.id, v.id).subscribe({ next: () => this.variants.set(this.variants().filter((x) => x.id !== v.id)), error: (e) => this.toast.error(errorMessage(e)) });
  }

  // ---- lifecycle actions ----
  archive(): void {
    const p = this.product(); if (!p || !confirm('Archiver ce produit ? Il disparaîtra de la boutique mais restera dans l’historique.')) return;
    this.api.archiveProduct(p.id).subscribe({ next: () => this.load(p.id), error: (e) => this.toast.error(errorMessage(e)) });
  }
  restore(): void {
    const p = this.product(); if (!p) return;
    this.api.restoreProduct(p.id).subscribe({ next: (x) => this.fill(x), error: (e) => this.toast.error(errorMessage(e)) });
  }
  hardDelete(): void {
    const p = this.product(); if (!p) return;
    const typed = prompt(`Suppression DÉFINITIVE (irréversible). Refusée si le produit figure dans des commandes.\nTapez le SKU « ${p.sku} » pour confirmer :`);
    if (typed !== p.sku) return;
    this.api.deleteProduct(p.id).subscribe({ next: () => { this.toast.success('Produit supprimé'); this.router.navigateByUrl('/admin/produits'); }, error: (e) => this.toast.error(errorMessage(e)) });
  }
  duplicate(): void {
    const p = this.product(); if (!p) return;
    this.api.duplicateProduct(p.id).subscribe({ next: (x) => { this.toast.success('Copie créée'); this.router.navigate(['/admin/produits', x.id]); }, error: (e) => this.toast.error(errorMessage(e)) });
  }

  tierGroups(): FormGroup[] { return this.tiers.controls; }
  unitGroups(): FormGroup[] { return this.units.controls; }
  asArray(a: FormArray): FormArray { return a; }
}
