import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormArray, FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AdminQuotation, QuotationFile } from '../../core/models/api.models';
import { AdminApi } from '../../core/services/admin-api';
import { errorMessage, saveBlob } from '../../core/services/api';
import { ToastService } from '../../core/services/toast';
import { Icon } from '../../shared/components/icon';
import { StatusBadge } from '../../shared/components/ui';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { QUOTE_NEXT, QUOTE_STATUS_FR } from './admin-shared';

@Component({
  selector: 'app-admin-quotation-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, ReactiveFormsModule, RouterLink, DatePipe, Icon, StatusBadge, MoneyPipe],
  template: `
    @if (q(); as q) {
      <div class="row head">
        <a routerLink="/admin/devis" class="btn btn-ghost btn-sm">← Devis</a>
        <h1>{{ q.reference }}</h1><app-status [status]="q.status" [label]="labels[q.status]" />
        <span class="spacer"></span><span class="muted small">Reçu le {{ q.created_at | date: 'dd/MM/yyyy HH:mm' }}</span>
      </div>
      <div class="layout">
        <div class="col">
          <section class="card card-pad">
            <h3>Besoin client</h3>
            <dl class="specs">
              <dt>Produit</dt><dd>{{ q.product_type }}</dd>
              <dt>Quantité</dt><dd>{{ q.quantity }}</dd>
              @if (q.material) { <dt>Matière</dt><dd>{{ q.material }}</dd> }
              @if (q.length || q.width || q.height) { <dt>Dimensions</dt><dd>{{ q.length ?? '–' }} × {{ q.width ?? '–' }} × {{ q.height ?? '–' }} {{ q.dimension_unit }}</dd> }
              @if (q.thickness) { <dt>Épaisseur</dt><dd>{{ q.thickness }}</dd> }
              @if (q.color) { <dt>Couleur</dt><dd>{{ q.color }}</dd> }
              <dt>Impression</dt><dd>{{ q.printing_required ? 'Oui' : 'Non' }}@if (q.printing_colors) { · {{ q.printing_colors }} couleur(s) }</dd>
              @if (q.printing_details) { <dt>Détails impression</dt><dd>{{ q.printing_details }}</dd> }
              @if (q.desired_date) { <dt>Date souhaitée</dt><dd>{{ q.desired_date | date: 'dd/MM/yyyy' }}</dd> }
              @if (q.delivery_location) { <dt>Livraison</dt><dd>{{ q.delivery_location }}</dd> }
            </dl>
            @if (q.instructions) { <h4>Instructions</h4><p class="note">{{ q.instructions }}</p> }
            @if (q.files.length) {
              <h4>Fichiers joints</h4>
              <div class="files">@for (f of q.files; track f.id) {
                <button class="btn btn-light btn-sm" (click)="download(f)"><app-icon [name]="'download'" [size]="14" /> {{ f.original_name }} <span class="muted">({{ f.kind }}, {{ (f.size_bytes / 1024).toFixed(0) }} Ko)</span></button>
              }</div>
            }
            @if (q.customer_response_note) { <h4>Réponse du client</h4><p class="note">{{ q.customer_response_note }}</p> }
          </section>

          <section class="card card-pad">
            <div class="row"><h3>Offre</h3><span class="spacer"></span>@if (q.sent_at) { <span class="muted small">Envoyée le {{ q.sent_at | date: 'dd/MM/yyyy' }}</span> }</div>
            @if (editableOffer()) {
              <form [formGroup]="offer" (ngSubmit)="saveOffer()">
                <table class="table compact">
                  <thead><tr><th>Désignation *</th><th>Quantité *</th><th>Prix unitaire HT/TTC *</th><th class="num">Total</th><th></th></tr></thead>
                  <tbody formArrayName="items">
                    @for (g of itemGroups(); track $index; let i = $index) {
                      <tr [formGroupName]="i">
                        <td><input class="input input-sm" formControlName="description" /></td>
                        <td><input class="input input-sm" type="number" min="1" formControlName="quantity" /></td>
                        <td><input class="input input-sm" type="number" min="0" step="0.001" formControlName="unit_price" /></td>
                        <td class="num">{{ ((g.value.quantity || 0) * (g.value.unit_price || 0)) | money }}</td>
                        <td><button type="button" class="icon-btn" (click)="items.removeAt(i)" [disabled]="items.length === 1"><app-icon [name]="'trash'" [size]="16" /></button></td>
                      </tr>
                    }
                  </tbody>
                </table>
                <button type="button" class="btn btn-light btn-sm" (click)="addItem()"><app-icon [name]="'plus'" [size]="16" /> Ligne</button>
                <div class="form-grid" style="margin-top:14px">
                  <div class="field"><label for="sf">Frais de livraison</label><input id="sf" class="input" type="number" min="0" step="0.001" formControlName="shipping_fee" /></div>
                  <div class="field"><label for="lt">Délai de production (jours) *</label><input id="lt" class="input" type="number" min="0" formControlName="lead_time_days" /></div>
                  <div class="field"><label for="vu">Valable jusqu'au *</label><input id="vu" class="input" type="date" formControlName="valid_until" /></div>
                  <div class="field"><span class="label">Total offre</span><strong class="price total">{{ offerTotal() | money }}</strong></div>
                  <div class="field full"><label for="om">Message au client</label><textarea id="om" class="textarea" rows="3" formControlName="offer_message"></textarea></div>
                </div>
                <p class="hint">Saisissez uniquement des prix et délais validés par la production. L'offre n'est visible par le client qu'après envoi.</p>
                <div class="row"><button class="btn btn-outline" [disabled]="busy()">Enregistrer l'offre</button>
                  @if (q.status === 'prepared') { <button type="button" class="btn" (click)="send()" [disabled]="busy() || offer.dirty">Envoyer au client</button> }</div>
              </form>
            } @else if (q.offer_total !== null) {
              <table class="table"><tbody>
                @for (i of q.items; track $index) { <tr><td>{{ i.description }}</td><td class="num">{{ i.quantity }} × {{ i.unit_price | money }}</td><td class="num">{{ i.line_total | money }}</td></tr> }
                <tr><td colspan="2">Livraison</td><td class="num">{{ q.offer_shipping_fee | money }}</td></tr>
                <tr><td colspan="2"><strong>Total</strong></td><td class="num"><strong>{{ q.offer_total | money }}</strong></td></tr>
              </tbody></table>
              <p class="small">Délai : {{ q.lead_time_days }} j · Valable jusqu'au {{ q.valid_until | date: 'dd/MM/yyyy' }}</p>
              @if (q.status === 'sent') { <button class="btn btn-light btn-sm" (click)="setStatus('prepared')">Modifier l'offre (repasse en préparation)</button> }
            } @else { <p class="muted">Passez la demande « En étude » pour préparer une offre.</p> }
          </section>
        </div>

        <div class="col">
          <section class="card card-pad">
            <h3>Workflow</h3>
            @if (next().length) {
              <div class="field"><label for="ns">Passer à</label>
                <select id="ns" class="select" [(ngModel)]="newStatus">@for (s of next(); track s) { <option [value]="s">{{ labels[s] }}</option> }</select></div>
              <div class="field"><label for="nn">Note</label><input id="nn" class="input" [(ngModel)]="note" /></div>
              <button class="btn btn-block" (click)="setStatus(newStatus)" [disabled]="busy() || !newStatus">Mettre à jour</button>
            }
            @if (q.status === 'accepted') {
              <button class="btn btn-block" style="margin-top:10px" (click)="convert()" [disabled]="busy()">Convertir en commande</button>
            }
            @if (q.converted_order_id) { <a class="btn btn-light btn-block" style="margin-top:10px" [routerLink]="['/admin/commandes', q.converted_order_id]">Voir la commande</a> }
            <ul class="hist">@for (h of q.history; track $index) { <li><span class="muted small">{{ h.created_at | date: 'dd/MM HH:mm' }}</span> {{ labels[h.to_status] ?? h.to_status }}@if (h.note) { — {{ h.note }} }</li> }</ul>
          </section>
          <section class="card card-pad">
            <h3>Contact</h3>
            <p>{{ q.contact_name }}@if (q.company_name) { <br /><strong>{{ q.company_name }}</strong> }<br /><a [href]="'tel:' + q.phone">{{ q.phone }}</a><br /><a [href]="'mailto:' + q.email">{{ q.email }}</a></p>
            @if (q.user_id) { <a class="small" [routerLink]="['/admin/clients', q.user_id]">Fiche client</a> }
          </section>
          <section class="card card-pad">
            <h3>Notes internes</h3>
            <textarea class="textarea" rows="4" [(ngModel)]="internal"></textarea>
            <button class="btn btn-light btn-sm" style="margin-top:8px" (click)="saveNotes()">Enregistrer</button>
          </section>
        </div>
      </div>
    } @else { <div class="spinner"></div> }
  `,
  styles: `
    .head { margin-bottom: 14px; flex-wrap: wrap; h1 { margin: 0; font-size: 1.4rem; } }
    .layout { display: grid; grid-template-columns: 1fr 340px; gap: 16px; align-items: start; }
    .col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
    h3 { font-size: 1rem; } h4 { font-size: .9rem; margin: 14px 0 6px; }
    .specs { display: grid; grid-template-columns: max-content 1fr; gap: 6px 18px; margin: 0; dt { color: var(--ink-500); } dd { margin: 0; font-weight: 600; } }
    .note { white-space: pre-line; background: var(--paper-light); padding: 10px; border-radius: var(--radius); }
    .files { display: flex; flex-wrap: wrap; gap: 8px; }
    .compact td, .compact th { padding: 6px; }
    .total { font-size: 1.3rem; }
    .hist { list-style: none; padding: 0; margin: 14px 0 0; display: grid; gap: 6px; font-size: .85rem; }
    .field { margin-bottom: 10px; }
    @media (max-width: 1000px) { .layout { grid-template-columns: 1fr; } }
  `,
})
export class AdminQuotationDetail {
  readonly id = input.required<string>();
  private api = inject(AdminApi);
  private fb = inject(FormBuilder);
  private toast = inject(ToastService);
  private router = inject(Router);
  readonly labels = QUOTE_STATUS_FR;
  readonly q = signal<AdminQuotation | null>(null);
  readonly busy = signal(false);
  readonly next = computed(() => QUOTE_NEXT[this.q()?.status ?? ''] ?? []);
  readonly editableOffer = computed(() => ['under_review', 'prepared', 'expired'].includes(this.q()?.status ?? ''));
  newStatus = ''; note = ''; internal = '';

  readonly items = this.fb.array<FormGroup>([]);
  readonly offer = this.fb.group({
    items: this.items,
    shipping_fee: [0, Validators.min(0)],
    lead_time_days: [null as number | null, [Validators.required, Validators.min(0)]],
    valid_until: ['', Validators.required],
    offer_message: [''],
  });
  private offerValue = signal(0);
  readonly offerTotal = this.offerValue.asReadonly();

  constructor() {
    this.offer.valueChanges.subscribe(() => this.recompute());
  }
  ngOnInit(): void { this.reload(); }
  private reload(): void { this.api.quotation(Number(this.id())).subscribe({ next: (q) => this.set(q), error: (e) => this.toast.error(errorMessage(e)) }); }

  private set(q: AdminQuotation): void {
    this.q.set(q);
    this.newStatus = QUOTE_NEXT[q.status]?.[0] ?? '';
    this.note = '';
    this.internal = q.internal_notes ?? '';
    this.items.clear();
    if (q.items.length) q.items.forEach((i) => this.addItem(i.description, i.quantity, i.unit_price));
    else this.addItem(q.product_type, q.quantity, null);
    this.offer.patchValue({ shipping_fee: q.offer_shipping_fee ?? 0, lead_time_days: q.lead_time_days, valid_until: q.valid_until ?? '', offer_message: q.offer_message ?? '' }, { emitEvent: false });
    this.offer.markAsPristine();
    this.recompute();
  }
  itemGroups(): FormGroup[] { return (this.items as FormArray<FormGroup>).controls; }
  addItem(description = '', quantity: number | null = 1, unit_price: number | null = null): void {
    this.items.push(this.fb.group({ description: [description, [Validators.required, Validators.minLength(2)]], quantity: [quantity, [Validators.required, Validators.min(1)]], unit_price: [unit_price, [Validators.required, Validators.min(0)]] }));
  }
  private recompute(): void {
    const v = this.offer.getRawValue();
    const sub = (v.items as { quantity: number; unit_price: number }[]).reduce((s, i) => s + (Number(i.quantity) || 0) * (Number(i.unit_price) || 0), 0);
    this.offerValue.set(Math.round((sub + (Number(v.shipping_fee) || 0)) * 1000) / 1000);
  }

  saveOffer(): void {
    const q = this.q(); if (!q) return;
    if (this.offer.invalid) { this.offer.markAllAsTouched(); this.toast.error('Offre incomplète'); return; }
    this.busy.set(true);
    const v = this.offer.getRawValue();
    this.api.quotationOffer(q.id, { ...v, offer_message: v.offer_message || null }).subscribe({
      next: (x) => { this.busy.set(false); this.set(x); this.toast.success('Offre enregistrée'); },
      error: (e) => { this.busy.set(false); this.toast.error(errorMessage(e)); },
    });
  }
  send(): void {
    const q = this.q(); if (!q || !confirm(`Envoyer l'offre de ${this.offerTotal()} TND au client ? Elle deviendra visible sur son espace.`)) return;
    this.busy.set(true);
    this.api.sendQuotation(q.id).subscribe({ next: (x) => { this.busy.set(false); this.set(x); this.toast.success('Offre envoyée'); }, error: (e) => { this.busy.set(false); this.toast.error(errorMessage(e)); } });
  }
  setStatus(s: string): void {
    const q = this.q(); if (!q || !s) return;
    if (s === 'rejected' && !confirm('Marquer ce devis comme refusé ?')) return;
    this.busy.set(true);
    this.api.quotationStatus(q.id, s, this.note || undefined).subscribe({ next: (x) => { this.busy.set(false); this.set(x); }, error: (e) => { this.busy.set(false); this.toast.error(errorMessage(e)); } });
  }
  convert(): void {
    const q = this.q(); if (!q || !confirm('Créer une commande à partir de ce devis accepté ?')) return;
    this.busy.set(true);
    this.api.convertQuotation(q.id).subscribe({ next: (o) => { this.toast.success(`Commande ${o.reference} créée`); this.router.navigate(['/admin/commandes', o.id]); }, error: (e) => { this.busy.set(false); this.toast.error(errorMessage(e)); } });
  }
  saveNotes(): void {
    const q = this.q(); if (!q) return;
    this.api.updateQuotation(q.id, { internal_notes: this.internal || null }).subscribe({ next: () => this.toast.success('Notes enregistrées'), error: (e) => this.toast.error(errorMessage(e)) });
  }
  download(f: QuotationFile): void {
    const q = this.q(); if (!q) return;
    this.api.quotationFile(q.id, f.id).subscribe({ next: (b) => saveBlob(b, f.original_name), error: (e) => this.toast.error(errorMessage(e)) });
  }
}
