import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslatePipe } from '../../core/i18n/i18n';
import { OrderStatus, StatusEvent } from '../../core/models/api.models';
import { Icon } from '../../shared/components/icon';

const FLOW: OrderStatus[] = ['pending', 'confirmed', 'processing', 'ready_for_shipment', 'shipped', 'delivered'];

@Component({
  selector: 'app-order-timeline',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, TranslatePipe, Icon],
  template: `
    @if (status() === 'cancelled') {
      <div class="alert alert-error">{{ 'status.cancelled' | t }}</div>
    } @else {
      <ol class="flow">
        @for (s of flow; track s; let i = $index) {
          <li [class.done]="i <= index()" [class.current]="i === index()">
            <span class="dot">@if (i <= index()) { <app-icon [name]="'check'" [size]="14" /> }</span>
            <span class="lbl">{{ 'status.' + s | t }}</span>
            @if (dateOf(s); as d) { <span class="muted small">{{ d | date: 'dd/MM HH:mm' }}</span> }
          </li>
        }
      </ol>
    }
  `,
  styles: `
    .flow { list-style: none; padding: 0; margin: 16px 0 0; display: grid; grid-template-columns: repeat(6, 1fr); gap: 4px; }
    li { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 6px; position: relative; font-size: .8rem; }
    li::before { content: ''; position: absolute; top: 13px; inset-inline-start: -50%; width: 100%; height: 3px; background: var(--ink-200); z-index: 0; }
    li:first-child::before { display: none; }
    li.done::before { background: var(--brand-500); }
    .dot { position: relative; z-index: 1; width: 28px; height: 28px; border-radius: 50%; background: #fff; border: 3px solid var(--ink-200); display: grid; place-items: center; color: #fff; }
    li.done .dot { background: var(--brand-600); border-color: var(--brand-600); }
    li.current .dot { box-shadow: 0 0 0 5px var(--brand-100); }
    .lbl { font-weight: 600; color: var(--ink-700); }
    @media (max-width: 600px) { .flow { grid-template-columns: 1fr; } li { flex-direction: row; text-align: start; } li::before { display: none; } }
  `,
})
export class OrderTimeline {
  readonly status = input.required<OrderStatus>();
  readonly history = input<StatusEvent[]>([]);
  readonly flow = FLOW;
  readonly index = computed(() => FLOW.indexOf(this.status()));
  dateOf(s: string): string | null {
    return this.history().find((h) => h.to_status === s)?.created_at ?? null;
  }
}
