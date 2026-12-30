import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/i18n';
import { Quotation } from '../../core/models/api.models';
import { errorMessage } from '../../core/services/api';
import { Shop } from '../../core/services/shop';
import { ToastService } from '../../core/services/toast';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { StatusBadge } from '../../shared/components/ui';

@Component({
  selector: 'app-quote-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DatePipe, FormsModule, TranslatePipe, MoneyPipe, StatusBadge],
  template: `
    <div class="container wrap">
      @if (error()) {
        <div class="section center"><div class="alert alert-error">{{ error() }}</div><a routerLink="/devis" class="btn" style="margin-top:16px">{{ 'quote.request' | t }}</a></div>
      } @else if (q(); as q) {
        <div class="page-head row">
          <div><span class="muted small">{{ 'quote.title' | t }}</span><h1>{{ q.reference }}</h1></div>
          <span class="spacer"></span><app-status [status]="q.status" prefix="qstatus." />
        </div>
        <div class="grid grid-2">
          <section class="card card-pad">
            <h3>{{ 'quote.request' | t }}</h3>
            <dl class="specs">
              <dt>{{ 'quote.product_type' | t }}</dt><dd>{{ q.product_type }}</dd>
              @if (q.material) { <dt>{{ 'quote.material' | t }}</dt><dd>{{ q.material }}</dd> }
              @if (q.length || q.width || q.height) { <dt>{{ 'quote.dimensions' | t }}</dt><dd>{{ q.length ?? '–' }} × {{ q.width ?? '–' }} × {{ q.height ?? '–' }} {{ q.dimension_unit }}</dd> }
              @if (q.thickness) { <dt>{{ 'quote.thickness' | t }}</dt><dd>{{ q.thickness }}</dd> }
              @if (q.color) { <dt>{{ 'quote.color' | t }}</dt><dd>{{ q.color }}</dd> }
              <dt>{{ 'quote.quantity' | t }}</dt><dd>{{ q.quantity }}</dd>
              <dt>{{ 'quote.printing' | t }}</dt><dd>{{ q.printing_required ? ('common.yes' | t) : ('common.no' | t) }}@if (q.printing_colors) { · {{ q.printing_colors }} coul. }</dd>
              @if (q.files.length) { <dt>Fichiers</dt><dd>{{ q.files.length }}</dd> }
            </dl>
            @if (q.instructions) { <p class="muted small">{{ q.instructions }}</p> }
          </section>
          <section class="card card-pad">
            <h3>{{ 'quote.offer' | t }}</h3>
            @if (q.offer_total !== null) {
              <table class="table">
                <tbody>
                  @for (i of q.items; track $index) { <tr><td>{{ i.description }}<div class="muted small">{{ i.quantity }} × {{ i.unit_price | money }}</div></td><td class="num">{{ i.line_total | money }}</td></tr> }
                  <tr><td>{{ 'cart.shipping' | t }}</td><td class="num">{{ q.offer_shipping_fee | money }}</td></tr>
                  <tr><td><strong>{{ 'cart.total' | t }}</strong></td><td class="num price"><strong>{{ q.offer_total | money }}</strong></td></tr>
                </tbody>
              </table>
              <p class="small">{{ 'quote.lead_time' | t }} : <strong>{{ 'quote.days' | t: { n: q.lead_time_days ?? '–' } }}</strong> · {{ 'quote.valid_until' | t }} <strong>{{ q.valid_until | date: 'dd/MM/yyyy' }}</strong></p>
              @if (q.offer_message) { <p class="note">{{ q.offer_message }}</p> }
              @if (q.status === 'sent') {
                <div class="field"><label for="nt">{{ 'quote.your_note' | t }}</label><textarea id="nt" class="textarea" rows="2" [(ngModel)]="note"></textarea></div>
                <div class="row" style="margin-top:12px">
                  <button class="btn" (click)="respond(true)" [disabled]="busy()">{{ 'quote.accept' | t }}</button>
                  <button class="btn btn-light" (click)="respond(false)" [disabled]="busy()">{{ 'quote.reject' | t }}</button>
                </div>
              }
              @if (q.status === 'accepted' || q.status === 'converted') { <div class="alert alert-success small">{{ 'quote.accepted' | t }}</div> }
            } @else {
              <p class="muted">{{ 'quote.waiting' | t }}</p>
            }
          </section>
        </div>
      } @else { <div class="spinner"></div> }
    </div>
  `,
  styles: `
    .wrap { max-width: 1000px; }
    .specs { display: grid; grid-template-columns: max-content 1fr; gap: 8px 20px; margin: 0 0 12px; dt { color: var(--ink-500); } dd { margin: 0; font-weight: 600; } }
    .note { white-space: pre-line; padding: 12px; background: var(--paper); border-radius: var(--radius); }
  `,
})
export class QuoteView {
  readonly reference = input.required<string>();
  readonly token = input<string>('');
  private shop = inject(Shop);
  private toast = inject(ToastService);
  readonly q = signal<Quotation | null>(null);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);
  note = '';

  ngOnInit(): void {
    this.shop.quotation(this.reference(), this.token() || null).subscribe({ next: (q) => this.q.set(q), error: (e) => this.error.set(errorMessage(e)) });
  }
  respond(accept: boolean): void {
    if (!accept && !confirm('Refuser cette offre ?')) return;
    this.busy.set(true);
    this.shop.respondQuotation(this.reference(), accept, this.note, this.token() || null).subscribe({
      next: (q) => { this.q.set(q); this.busy.set(false); },
      error: (e) => { this.busy.set(false); this.toast.error(errorMessage(e)); },
    });
  }
}
