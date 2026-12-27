import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ShippingMethod } from '../../core/models/api.models';
import { AdminApi } from '../../core/services/admin-api';
import { errorMessage } from '../../core/services/api';
import { Shop } from '../../core/services/shop';
import { ToastService } from '../../core/services/toast';
import { Icon } from '../../shared/components/icon';

type Testimonial = { name: string; company?: string; text: string };

@Component({
  selector: 'app-admin-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Icon],
  template: `
    <h1>Paramètres</h1>
    @if (s(); as s) {
      <div class="grid2">
        <section class="card card-pad">
          <h3>Entreprise & contact</h3>
          <p class="hint">Ces informations s'affichent sur le site. Laissez vide ce qui n'est pas confirmé : rien n'est inventé.</p>
          <div class="form-grid">
            <div class="field"><label for="cn">Nom commercial</label><input id="cn" class="input" [(ngModel)]="s['company_name']" /></div>
            <div class="field"><label for="ct">Slogan</label><input id="ct" class="input" [(ngModel)]="s['company_tagline']" /></div>
            <div class="field full"><label for="cd">Présentation</label><textarea id="cd" class="textarea" rows="3" [(ngModel)]="s['company_description']"></textarea></div>
            <div class="field"><label for="cp">Téléphone</label><input id="cp" class="input" [(ngModel)]="s['contact_phone']" /></div>
            <div class="field"><label for="cw">WhatsApp</label><input id="cw" class="input" [(ngModel)]="s['contact_whatsapp']" placeholder="+216…" /></div>
            <div class="field"><label for="ce">E-mail</label><input id="ce" class="input" type="email" [(ngModel)]="s['contact_email']" /></div>
            <div class="field"><label for="oh">Horaires</label><input id="oh" class="input" [(ngModel)]="s['opening_hours']" /></div>
            <div class="field full"><label for="ca">Adresse</label><input id="ca" class="input" [(ngModel)]="s['contact_address']" /></div>
            <div class="field"><label for="fb">Facebook (URL)</label><input id="fb" class="input" [(ngModel)]="s['social_facebook']" /></div>
            <div class="field"><label for="ig">Instagram (URL)</label><input id="ig" class="input" [(ngModel)]="s['social_instagram']" /></div>
          </div>
        </section>

        <section class="card card-pad">
          <h3>Taxes & commandes</h3>
          <div class="alert alert-warning small">À valider avec votre comptable : taux de TVA applicable et affichage TTC/HT. Ces règles s'appliquent aux nouvelles commandes uniquement.</div>
          <div class="form-grid">
            <div class="field"><label for="tr">Taux de TVA (%)</label><input id="tr" class="input" type="number" min="0" max="100" step="0.01" [(ngModel)]="s['tax_rate']" /></div>
            <div class="field"><label for="pit">Prix catalogue</label>
              <select id="pit" class="select" [(ngModel)]="s['prices_include_tax']"><option [ngValue]="true">TTC (taxe incluse)</option><option [ngValue]="false">HT (taxe ajoutée)</option></select></div>
            <div class="field"><label for="moa">Montant minimum de commande (TND)</label><input id="moa" class="input" type="number" min="0" step="0.001" [(ngModel)]="s['min_order_amount']" /></div>
            <div class="field"><label for="qv">Validité des devis (jours)</label><input id="qv" class="input" type="number" min="1" [(ngModel)]="s['quotation_validity_days']" /></div>
            <div class="field"><label for="lst">Seuil stock faible par défaut</label><input id="lst" class="input" type="number" min="0" [(ngModel)]="s['default_low_stock_threshold']" /></div>
            <label class="check"><input type="checkbox" [(ngModel)]="s['allow_guest_checkout']" /> Autoriser la commande sans compte</label>
          </div>
        </section>

        <section class="card card-pad">
          <h3>Témoignages clients</h3>
          <p class="hint">N'ajoutez que de vrais avis, avec l'accord des clients. La section est masquée tant que la liste est vide.</p>
          @for (t of testimonials(); track $index; let i = $index) {
            <div class="testi">
              <div class="form-grid">
                <div class="field"><label [for]="'tn' + i">Nom</label><input [id]="'tn' + i" class="input" [(ngModel)]="t.name" /></div>
                <div class="field"><label [for]="'tc' + i">Société</label><input [id]="'tc' + i" class="input" [(ngModel)]="t.company" /></div>
                <div class="field full"><label [for]="'tt' + i">Avis</label><textarea [id]="'tt' + i" class="textarea" rows="2" [(ngModel)]="t.text"></textarea></div>
              </div>
              <button class="btn btn-ghost btn-sm" (click)="removeTestimonial(i)">Retirer</button>
            </div>
          }
          <button class="btn btn-light btn-sm" (click)="addTestimonial()"><app-icon [name]="'plus'" [size]="16" /> Ajouter un témoignage</button>
        </section>

        <section class="card card-pad">
          <h3>Modes de livraison</h3>
          <table class="table compact">
            <thead><tr><th>Nom</th><th class="num">Frais</th><th class="num">Gratuit dès</th><th>Délai (j)</th><th>Actif</th><th></th></tr></thead>
            <tbody>
              @for (m of shipping(); track m.id) {
                <tr>
                  <td><input class="input input-sm" [(ngModel)]="m.name" /><input class="input input-sm desc" [(ngModel)]="m.description" placeholder="Description" /></td>
                  <td><input class="input input-sm num-in" type="number" min="0" step="0.001" [(ngModel)]="m.fee" /></td>
                  <td><input class="input input-sm num-in" type="number" min="0" step="0.001" [(ngModel)]="m.free_above" /></td>
                  <td class="days"><input class="input input-sm" type="number" min="0" [(ngModel)]="m.estimated_days_min" />–<input class="input input-sm" type="number" min="0" [(ngModel)]="m.estimated_days_max" /></td>
                  <td><input type="checkbox" [(ngModel)]="m.is_active" /></td>
                  <td><button class="btn btn-light btn-sm" (click)="saveShipping(m)">OK</button></td>
                </tr>
              }
              <tr class="new">
                <td><input class="input input-sm" [(ngModel)]="newShip.name" placeholder="Nouveau mode" /><input class="input input-sm desc" [(ngModel)]="newShip.code" placeholder="code (ex. express)" /></td>
                <td><input class="input input-sm num-in" type="number" min="0" step="0.001" [(ngModel)]="newShip.fee" /></td>
                <td></td><td></td><td></td>
                <td><button class="btn btn-sm" (click)="addShipping()">Ajouter</button></td>
              </tr>
            </tbody>
          </table>
          <p class="hint">Les frais à 0 s'affichent « Gratuite ». Configurez vos vrais tarifs avant la mise en ligne.</p>
        </section>
      </div>
      <div class="save-bar"><button class="btn btn-lg" (click)="save()" [disabled]="busy()">Enregistrer les paramètres</button></div>
    } @else { <div class="spinner"></div> }
  `,
  styles: `
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; margin-top: 14px; }
    h3 { font-size: 1rem; }
    .testi { border: 1px solid var(--ink-200); border-radius: var(--radius); padding: 12px; margin-bottom: 10px; }
    .compact td, .compact th { padding: 6px; vertical-align: top; }
    .desc { margin-top: 4px; font-size: .8rem; } .num-in { width: 90px; } .days { display: flex; gap: 4px; align-items: center; input { width: 56px; } }
    .new td { background: var(--paper-light); }
    .save-bar { position: sticky; bottom: 0; padding: 14px 0; background: linear-gradient(transparent, var(--paper-light) 40%); }
    @media (max-width: 1100px) { .grid2 { grid-template-columns: 1fr; } }
  `,
})
export class AdminSettings {
  private api = inject(AdminApi);
  private shop = inject(Shop);
  private toast = inject(ToastService);
  readonly s = signal<Record<string, unknown> | null>(null);
  readonly testimonials = signal<Testimonial[]>([]);
  readonly shipping = signal<ShippingMethod[]>([]);
  readonly busy = signal(false);
  newShip = { name: '', code: '', fee: 0 };

  constructor() {
    this.api.settings().subscribe({ next: (s) => { this.s.set({ ...s }); this.testimonials.set([...((s['testimonials'] as Testimonial[]) ?? [])]); }, error: (e) => this.toast.error(errorMessage(e)) });
    this.loadShipping();
  }
  loadShipping(): void { this.api.shippingMethods().subscribe((m) => this.shipping.set(m.map((x) => ({ ...x })))); }
  addTestimonial(): void { this.testimonials.set([...this.testimonials(), { name: '', company: '', text: '' }]); }
  removeTestimonial(i: number): void { this.testimonials.set(this.testimonials().filter((_, j) => j !== i)); }

  save(): void {
    const s = this.s(); if (!s) return;
    const payload: Record<string, unknown> = { ...s, testimonials: this.testimonials().filter((t) => t.name.trim() && t.text.trim()) };
    for (const k of ['tax_rate', 'min_order_amount', 'quotation_validity_days', 'default_low_stock_threshold']) payload[k] = Number(payload[k] ?? 0);
    this.busy.set(true);
    this.api.saveSettings(payload).subscribe({
      next: (r) => { this.busy.set(false); this.s.set({ ...r }); this.toast.success('Paramètres enregistrés'); this.shop.loadSettings(); },
      error: (e) => { this.busy.set(false); this.toast.error(errorMessage(e)); },
    });
  }
  saveShipping(m: ShippingMethod): void {
    const { code, id, sort_order, ...rest } = m;
    this.api.saveShipping({ id, ...rest, free_above: rest.free_above === null || (rest.free_above as unknown) === '' ? null : Number(rest.free_above), fee: Number(rest.fee) })
      .subscribe({ next: () => { this.toast.success('Livraison mise à jour'); this.loadShipping(); }, error: (e) => this.toast.error(errorMessage(e)) });
  }
  addShipping(): void {
    const n = this.newShip;
    if (!n.name.trim() || !n.code.trim()) { this.toast.error('Nom et code requis'); return; }
    this.api.saveShipping({ name: n.name, code: n.code.trim().toLowerCase(), fee: Number(n.fee) || 0 }).subscribe({
      next: () => { this.newShip = { name: '', code: '', fee: 0 }; this.loadShipping(); },
      error: (e) => this.toast.error(errorMessage(e)),
    });
  }
}
