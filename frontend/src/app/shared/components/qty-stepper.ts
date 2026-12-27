import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { Icon } from './icon';

@Component({
  selector: 'app-qty-stepper',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <div class="stepper" [class.sm]="small()">
      <button type="button" (click)="change(-step())" [disabled]="value() <= min()" aria-label="-"><app-icon [name]="'minus'" [size]="16" /></button>
      <input type="number" inputmode="numeric" [min]="min()" [value]="value()" (change)="onInput($event)" aria-label="Quantité" />
      <button type="button" (click)="change(step())" aria-label="+"><app-icon [name]="'plus'" [size]="16" /></button>
    </div>
  `,
  styles: `
    .stepper { display: inline-flex; align-items: center; border: 1.5px solid var(--ink-200); border-radius: var(--radius); background: #fff; height: 44px; overflow: hidden; }
    .stepper.sm { height: 36px; }
    button { width: 40px; height: 100%; border: 0; background: transparent; cursor: pointer; color: var(--ink-700); display: grid; place-items: center; }
    button:hover:not(:disabled) { background: var(--brand-50); color: var(--brand-700); }
    button:disabled { opacity: .35; cursor: not-allowed; }
    input { width: 76px; height: 100%; border: 0; text-align: center; font: 700 1rem var(--font-display); -moz-appearance: textfield; background: transparent; }
    .sm input { width: 60px; font-size: .9rem; }
    input::-webkit-outer-spin-button, input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
    input:focus { outline: none; }
  `,
})
export class QtyStepper {
  readonly value = model(1);
  readonly min = input(1);
  readonly step = input(1);
  readonly small = input(false);

  change(delta: number): void {
    this.value.set(Math.max(this.min(), this.value() + delta));
  }
  onInput(e: Event): void {
    const n = Math.floor(Number((e.target as HTMLInputElement).value));
    this.value.set(Number.isFinite(n) && n >= 1 ? n : this.min());
    (e.target as HTMLInputElement).value = String(this.value());
  }
}
