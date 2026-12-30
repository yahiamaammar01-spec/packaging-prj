import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Tier } from '../../core/models/api.models';
import { TranslatePipe } from '../../core/i18n/i18n';
import { MoneyPipe } from '../pipes/money.pipe';

/** Bulk pricing table; highlights the tier matching the current base quantity. */
@Component({
  selector: 'app-tier-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, MoneyPipe],
  template: `
    <table class="tiers">
      <thead><tr><th>{{ 'product.tiers.qty' | t }}</th><th class="num">{{ 'product.tiers.price' | t }}</th><th></th></tr></thead>
      <tbody>
        @for (t of rows(); track t.min_quantity) {
          <tr [class.active]="isActive(t)">
            <td>{{ t.min_quantity }}{{ t.max_quantity ? ' – ' + t.max_quantity : '+' }} <span class="muted">{{ unit() }}</span></td>
            <td class="num price">{{ t.unit_price | money }}</td>
            <td class="num">@if (saving(t) > 0) { <span class="badge b-green">-{{ saving(t) }}%</span> }</td>
          </tr>
        }
      </tbody>
    </table>
  `,
  styles: `
    .tiers { width: 100%; border-collapse: collapse; font-size: .9rem; }
    th { text-align: start; font: 700 .72rem var(--font-display); text-transform: uppercase; letter-spacing: .05em; color: var(--ink-500); padding: 8px 10px; border-bottom: 1px solid var(--ink-200); }
    td { padding: 9px 10px; border-bottom: 1px solid var(--ink-100); }
    .num { text-align: end; }
    tr.active td { background: var(--brand-50); }
    tr.active td:first-child { box-shadow: inset 3px 0 0 var(--brand-600); font-weight: 700; }
    [dir='rtl'] tr.active td:first-child { box-shadow: inset -3px 0 0 var(--brand-600); }
  `,
})
export class TierTable {
  readonly tiers = input.required<Tier[]>();
  readonly baseQuantity = input(0);
  readonly unit = input('');
  readonly reference = input<number | null>(null);
  readonly rows = computed(() =>
    this.tiers().filter((t) => t.price_group === 'all' || t.price_group === 'retail').sort((a, b) => a.min_quantity - b.min_quantity),
  );

  isActive(t: Tier): boolean {
    const q = this.baseQuantity();
    return q >= t.min_quantity && (t.max_quantity === null || q <= t.max_quantity);
  }
  saving(t: Tier): number {
    const ref = this.reference();
    return ref && ref > 0 ? Math.round(((ref - t.unit_price) / ref) * 100) : 0;
  }
}
