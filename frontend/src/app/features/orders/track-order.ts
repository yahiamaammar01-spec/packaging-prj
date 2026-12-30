import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../core/i18n/i18n';
import { OrderTrack } from '../../core/models/api.models';
import { Shop } from '../../core/services/shop';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { StatusBadge } from '../../shared/components/ui';
import { OrderTimeline } from './order-timeline';

@Component({
  selector: 'app-track-order',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, DatePipe, TranslatePipe, MoneyPipe, StatusBadge, OrderTimeline],
  template: `
    <div class="container wrap">
      <div class="page-head"><h1>{{ 'track.title' | t }}</h1><p class="muted">{{ 'track.text' | t }}</p></div>
      <form class="card card-pad form" (ngSubmit)="search()">
        <div class="field"><label for="r">{{ 'track.reference' | t }}</label><input id="r" name="r" class="input" [(ngModel)]="refValue" placeholder="CMD-2026-00001" required /></div>
        <div class="field"><label for="e">{{ 'checkout.email' | t }}</label><input id="e" name="e" type="email" class="input" [(ngModel)]="emailValue" required /></div>
        <button class="btn" [disabled]="loading()">{{ 'track.submit' | t }}</button>
      </form>
      @if (notFound()) { <div class="alert alert-error" style="margin-top:16px">{{ 'track.not_found' | t }}</div> }
      @if (result(); as o) {
        <div class="card card-pad" style="margin-top:20px">
          <div class="row"><h2 style="margin:0">{{ o.reference }}</h2><span class="spacer"></span><app-status [status]="o.status" /></div>
          <p class="muted small">{{ o.created_at | date: 'dd/MM/yyyy' }} · {{ o.total | money }}</p>
          <app-order-timeline [status]="o.status" [history]="o.history" />
        </div>
      }
    </div>
  `,
  styles: `
    .wrap { max-width: 860px; }
    .form { display: grid; grid-template-columns: 1fr 1fr auto; gap: 14px; align-items: end; }
    @media (max-width: 700px) { .form { grid-template-columns: 1fr; } }
  `,
})
export class TrackOrder {
  readonly ref = input<string>('');
  private shop = inject(Shop);
  readonly result = signal<OrderTrack | null>(null);
  readonly notFound = signal(false);
  readonly loading = signal(false);
  refValue = '';
  emailValue = '';

  ngOnInit(): void {
    this.refValue = this.ref();
    // The e-mail comes through navigation state, never the URL (personal data must not end up in logs/history).
    this.emailValue = (history.state?.email as string | undefined) ?? '';
    if (this.refValue && this.emailValue) this.search();
  }
  search(): void {
    if (!this.refValue.trim() || !this.emailValue.trim()) return;
    this.loading.set(true);
    this.notFound.set(false);
    this.shop.track(this.refValue.trim(), this.emailValue.trim()).subscribe({
      next: (o) => { this.result.set(o); this.loading.set(false); },
      error: () => { this.result.set(null); this.notFound.set(true); this.loading.set(false); },
    });
  }
}
