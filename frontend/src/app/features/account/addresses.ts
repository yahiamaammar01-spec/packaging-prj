import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslatePipe } from '../../core/i18n/i18n';
import { Address } from '../../core/models/api.models';
import { errorMessage } from '../../core/services/api';
import { Shop } from '../../core/services/shop';
import { ToastService } from '../../core/services/toast';
import { Icon } from '../../shared/components/icon';

@Component({
  selector: 'app-addresses',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, TranslatePipe, Icon],
  template: `
    <div class="card card-pad stack">
      <div class="row"><h2>{{ 'account.addresses' | t }}</h2><span class="spacer"></span>
        @if (!editing()) { <button class="btn btn-sm" (click)="edit(null)"><app-icon [name]="'plus'" [size]="16" /> {{ 'account.add_address' | t }}</button> }</div>
      @if (editing()) {
        <form [formGroup]="form" (ngSubmit)="save()" class="stack">
          <div class="form-grid">
            <div class="field"><label for="lb">{{ 'account.label' | t }}</label><input id="lb" class="input" formControlName="label" placeholder="Siège, dépôt…" /></div>
            <div class="field"><label for="fn">{{ 'checkout.name' | t }} *</label><input id="fn" class="input" formControlName="full_name" /></div>
            <div class="field"><label for="ph">{{ 'checkout.phone' | t }} *</label><input id="ph" class="input" formControlName="phone" /></div>
            <div class="field"><label for="co">{{ 'checkout.company' | t }}</label><input id="co" class="input" formControlName="company_name" /></div>
            <div class="field full"><label for="l1">{{ 'checkout.address' | t }} *</label><input id="l1" class="input" formControlName="line1" /></div>
            <div class="field full"><label for="l2">{{ 'checkout.address2' | t }}</label><input id="l2" class="input" formControlName="line2" /></div>
            <div class="field"><label for="ci">{{ 'checkout.city' | t }} *</label><input id="ci" class="input" formControlName="city" /></div>
            <div class="field"><label for="gv">{{ 'checkout.governorate' | t }}</label><input id="gv" class="input" formControlName="governorate" /></div>
            <div class="field"><label for="pc">{{ 'checkout.postal' | t }}</label><input id="pc" class="input" formControlName="postal_code" /></div>
            <label class="check"><input type="checkbox" formControlName="is_default" /> {{ 'account.default' | t }}</label>
          </div>
          <div class="row"><button class="btn">{{ 'common.save' | t }}</button><button type="button" class="btn btn-light" (click)="editing.set(false)">{{ 'common.cancel' | t }}</button></div>
        </form>
      }
      <div class="grid grid-2">
        @for (a of list(); track a.id) {
          <div class="addr">
            <div class="row"><strong>{{ a.label || a.full_name }}</strong>@if (a.is_default) { <span class="badge b-green">{{ 'account.default' | t }}</span> }</div>
            <p class="small">{{ a.full_name }}<br />{{ a.line1 }}@if (a.line2) { , {{ a.line2 }} }<br />{{ a.postal_code }} {{ a.city }}<br />{{ a.phone }}</p>
            <div class="row"><button class="btn btn-light btn-sm" (click)="edit(a)">{{ 'account.edit' | t }}</button><button class="btn btn-ghost btn-sm" (click)="remove(a)">{{ 'account.delete' | t }}</button></div>
          </div>
        }
      </div>
    </div>
  `,
  styles: `.addr { border: 1px solid var(--ink-200); border-radius: var(--radius); padding: 14px; }`,
})
export class Addresses {
  private shop = inject(Shop);
  private toast = inject(ToastService);
  private fb = inject(FormBuilder);
  readonly list = signal<Address[]>([]);
  readonly editing = signal(false);
  private editId: number | undefined;
  readonly form = this.fb.nonNullable.group({
    label: [''], full_name: ['', [Validators.required, Validators.minLength(2)]], phone: ['', [Validators.required, Validators.minLength(6)]],
    company_name: [''], line1: ['', [Validators.required, Validators.minLength(3)]], line2: [''], city: ['', [Validators.required, Validators.minLength(2)]],
    governorate: [''], postal_code: [''], country: ['TN'], is_default: [false],
  });

  constructor() { this.load(); }
  load(): void { this.shop.addresses().subscribe((l) => this.list.set(l)); }
  edit(a: Address | null): void {
    this.editId = a?.id;
    this.form.reset();
    if (a) this.form.patchValue({ ...a, label: a.label ?? '', company_name: a.company_name ?? '', line2: a.line2 ?? '', governorate: a.governorate ?? '', postal_code: a.postal_code ?? '' });
    this.editing.set(true);
  }
  save(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const v = this.form.getRawValue();
    const payload = Object.fromEntries(Object.entries(v).map(([k, val]) => [k, val === '' ? null : val])) as unknown as Address;
    payload.id = this.editId;
    this.shop.saveAddress(payload).subscribe({ next: () => { this.editing.set(false); this.load(); }, error: (e) => this.toast.error(errorMessage(e)) });
  }
  remove(a: Address): void {
    if (!confirm('Supprimer cette adresse ?')) return;
    this.shop.deleteAddress(a.id!).subscribe({ next: () => this.load(), error: (e) => this.toast.error(errorMessage(e)) });
  }
}
