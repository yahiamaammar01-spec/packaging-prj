import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { map, of, switchMap } from 'rxjs';
import { AdminCustomer, Page } from '../../core/models/api.models';
import { AdminApi } from '../../core/services/admin-api';
import { errorMessage } from '../../core/services/api';
import { ToastService } from '../../core/services/toast';
import { Icon } from '../../shared/components/icon';
import { Pagination, StatusBadge } from '../../shared/components/ui';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { BUSINESS_STATUS_FR, PRICE_GROUP_FR } from './admin-shared';

@Component({
  selector: 'app-admin-customers',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, DatePipe, Icon, Pagination, StatusBadge, MoneyPipe],
  template: `
    <div class="row head"><h1>Clients</h1><span class="spacer"></span><button class="btn btn-sm" (click)="creating.set(!creating())"><app-icon [name]="'plus'" [size]="16" /> Nouveau client</button></div>
    @if (creating()) {
      <form class="card card-pad new" (ngSubmit)="create()">
        <div class="form-grid">
          <div class="field"><label for="nn">Nom *</label><input id="nn" name="nn" class="input" [(ngModel)]="nv.full_name" required /></div>
          <div class="field"><label for="ne">E-mail *</label><input id="ne" name="ne" type="email" class="input" [(ngModel)]="nv.email" required /></div>
          <div class="field"><label for="np">Téléphone</label><input id="np" name="np" class="input" [(ngModel)]="nv.phone" /></div>
          <div class="field"><label for="nt">Type</label><select id="nt" name="nt" class="select" [(ngModel)]="nv.account_type"><option value="individual">Particulier</option><option value="business">Professionnel</option></select></div>
          @if (nv.account_type === 'business') { <div class="field"><label for="nc">Société *</label><input id="nc" name="nc" class="input" [(ngModel)]="nv.company_name" /></div> }
          <div class="field"><label for="npw">Mot de passe initial *</label><input id="npw" name="npw" type="password" class="input" [(ngModel)]="nv.password" autocomplete="new-password" /><span class="hint">8 caractères min. À communiquer au client de façon sécurisée.</span></div>
        </div>
        <div class="row"><button class="btn btn-sm">Créer</button><button type="button" class="btn btn-light btn-sm" (click)="creating.set(false)">Annuler</button></div>
      </form>
    }
    <div class="card filters">
      <input class="input input-sm" placeholder="Nom, e-mail, téléphone, société…" [(ngModel)]="q" (keyup.enter)="load(1)" />
      <select class="select input-sm" [(ngModel)]="type" (ngModelChange)="load(1)"><option value="">Tous types</option><option value="individual">Particuliers</option><option value="business">Professionnels</option></select>
      <select class="select input-sm" [(ngModel)]="bstatus" (ngModelChange)="load(1)"><option value="">Statut pro : tous</option><option value="pending">À valider</option><option value="approved">Approuvés</option><option value="rejected">Refusés</option></select>
      <select class="select input-sm" [(ngModel)]="role" (ngModelChange)="load(1)"><option value="customer">Clients</option><option value="">Tous les comptes</option><option value="staff">Équipe</option><option value="admin">Admins</option></select>
      <button class="btn btn-sm" (click)="load(1)">Filtrer</button>
    </div>
    @if (page(); as p) {
      <div class="card table-wrap">
        <table class="table">
          <thead><tr><th>Client</th><th>Type</th><th>Compte pro</th><th>Groupe</th><th class="num">Commandes</th><th class="num">Total</th><th>Inscrit</th><th>Actif</th></tr></thead>
          <tbody>
            @for (c of p.items; track c.id) {
              <tr class="click" (click)="open(c.id)">
                <td><a [routerLink]="['/admin/clients', c.id]"><strong>{{ c.full_name }}</strong></a><div class="muted small">{{ c.email }} · {{ c.phone ?? '' }}</div></td>
                <td>{{ c.account_type === 'business' ? 'Pro' : 'Particulier' }}@if (c.role !== 'customer') { <span class="badge b-dark">{{ c.role }}</span> }</td>
                <td>@if (c.business_profile; as bp) { {{ bp.company_name }} <app-status [status]="bp.status" [label]="bLabels[bp.status]" /> } @else { — }</td>
                <td>{{ groups[c.price_group] }}</td>
                <td class="num">{{ c.order_count }}</td><td class="num">{{ c.total_spent | money }}</td>
                <td>{{ c.created_at | date: 'dd/MM/yy' }}</td>
                <td>@if (c.is_active) { <span class="badge b-green">Oui</span> } @else { <span class="badge b-red">Non</span> }</td>
              </tr>
            } @empty { <tr><td colspan="8" class="muted center">Aucun client.</td></tr> }
          </tbody>
        </table>
      </div>
      <app-pagination [page]="p.page" [pages]="p.pages" (go)="load($event)" />
    } @else { <div class="spinner"></div> }
  `,
  styles: `
    .head { margin-bottom: 14px; h1 { margin: 0; } }
    .new { margin-bottom: 14px; display: flex; flex-direction: column; gap: 12px; }
    .filters { display: flex; gap: 10px; flex-wrap: wrap; padding: 12px; margin-bottom: 14px; input { max-width: 280px; } select { width: auto; } }
    .click { cursor: pointer; } .click:hover td { background: var(--paper-light); }
  `,
})
export class AdminCustomers {
  readonly business_status = input<string>('');
  private api = inject(AdminApi);
  private toast = inject(ToastService);
  private router = inject(Router);
  readonly groups = PRICE_GROUP_FR;
  readonly bLabels = BUSINESS_STATUS_FR;
  readonly page = signal<Page<AdminCustomer> | null>(null);
  readonly creating = signal(false);
  q = ''; type = ''; bstatus = ''; role = 'customer';
  nv = { full_name: '', email: '', phone: '', account_type: 'individual', company_name: '', password: '' };

  ngOnInit(): void { this.bstatus = this.business_status(); this.load(1); }
  load(n: number): void {
    this.api.customers({ q: this.q || null, account_type: this.type || null, business_status: this.bstatus || null, role: this.role || null, page: n })
      .subscribe({ next: (p) => this.page.set(p), error: (e) => this.toast.error(errorMessage(e)) });
  }
  open(id: number): void { this.router.navigate(['/admin/clients', id]); }
  create(): void {
    const v = this.nv;
    const payload = {
      full_name: v.full_name, email: v.email, phone: v.phone || null, account_type: v.account_type, password: v.password, role: 'customer',
    };
    this.api.createCustomer(payload).pipe(
      switchMap((c) => (v.account_type === 'business' && v.company_name.trim()
        ? this.api.upsertBusinessProfile(c.id, { company_name: v.company_name.trim(), contact_person: v.full_name }).pipe(map(() => c))
        : of(c))),
    ).subscribe({
      next: (c) => { this.toast.success('Client créé'); this.router.navigate(['/admin/clients', c.id]); },
      error: (e) => this.toast.error(errorMessage(e)),
    });
  }
}
