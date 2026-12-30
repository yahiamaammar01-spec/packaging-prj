import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/i18n';
import { errorMessage } from '../../core/services/api';
import { Auth } from '../../core/services/auth';
import { Shop } from '../../core/services/shop';
import { Icon } from '../../shared/components/icon';

const MAX_FILE_MB = 10;

@Component({
  selector: 'app-quote-request',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe, Icon],
  templateUrl: './quote-request.html',
  styles: `
    .wrap { max-width: 920px; }
    section.card { margin-bottom: 18px; }
    h2 { font-size: 1.1rem; }
    .dims { display: grid; grid-template-columns: repeat(4, 1fr) 100px; gap: 12px; }
    .files { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
    .file { display: inline-flex; align-items: center; gap: 6px; padding: 6px 10px; border-radius: 999px; background: var(--paper); font-size: .82rem; }
    .file button { border: 0; background: none; cursor: pointer; color: var(--ink-500); padding: 0; display: inline-flex; }
    .drop { display: flex; align-items: center; justify-content: center; gap: 10px; padding: 18px; border: 2px dashed var(--ink-200); border-radius: var(--radius); cursor: pointer; color: var(--ink-600); }
    .drop:hover { border-color: var(--brand-400, var(--brand-300)); background: var(--brand-50); }
    .drop input { display: none; }
    .done { text-align: center; display: flex; flex-direction: column; align-items: center; gap: 10px; }
    .ok { width: 68px; height: 68px; border-radius: 50%; background: var(--brand-100); color: var(--brand-700); display: grid; place-items: center; }
    @media (max-width: 700px) { .dims { grid-template-columns: 1fr 1fr; } }
  `,
})
export class QuoteRequest {
  readonly produit = input<string>('');
  private fb = inject(FormBuilder);
  private shop = inject(Shop);
  private auth = inject(Auth);

  readonly logos = signal<File[]>([]);
  readonly refs = signal<File[]>([]);
  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);
  readonly sent = signal<{ reference: string; access_token: string } | null>(null);

  readonly form = this.fb.group({
    contact_name: ['', [Validators.required, Validators.minLength(2)]],
    email: ['', [Validators.required, Validators.email]],
    phone: ['', [Validators.required, Validators.minLength(6)]],
    company_name: [''],
    delivery_location: [''],
    product_type: ['', [Validators.required, Validators.minLength(2)]],
    material: [''],
    width: [null as number | null, Validators.min(0)],
    height: [null as number | null, Validators.min(0)],
    length: [null as number | null, Validators.min(0)],
    thickness: [null as number | null, Validators.min(0)],
    dimension_unit: ['cm'],
    color: [''],
    quantity: [null as number | null, [Validators.required, Validators.min(1)]],
    printing_required: [false],
    printing_colors: [null as number | null, [Validators.min(0), Validators.max(12)]],
    printing_details: [''],
    instructions: [''],
    desired_date: [''],
  });

  ngOnInit(): void {
    const u = this.auth.user();
    if (u) this.form.patchValue({ contact_name: u.full_name, email: u.email, phone: u.phone ?? '', company_name: u.business_profile?.company_name ?? '' });
    if (this.produit()) this.form.patchValue({ product_type: this.produit() });
  }

  pick(ev: Event, kind: 'logo' | 'ref'): void {
    const input = ev.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    const tooBig = files.find((f) => f.size > MAX_FILE_MB * 1024 * 1024);
    if (tooBig) { this.error.set(`${tooBig.name} : > ${MAX_FILE_MB} Mo`); return; }
    const target = kind === 'logo' ? this.logos : this.refs;
    target.set([...target(), ...files].slice(0, 5));
  }
  drop(kind: 'logo' | 'ref', i: number): void {
    const target = kind === 'logo' ? this.logos : this.refs;
    target.set(target().filter((_, idx) => idx !== i));
  }

  submit(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.submitting.set(true);
    this.error.set(null);
    const v = this.form.getRawValue();
    const clean = Object.fromEntries(Object.entries(v).map(([k, val]) => [k, val === '' ? null : val]));
    clean['dimension_unit'] = v.dimension_unit || 'cm';
    clean['printing_required'] = !!v.printing_required;
    this.shop.submitQuotation(clean, this.logos(), this.refs()).subscribe({
      next: (r) => { this.submitting.set(false); this.sent.set(r); window.scrollTo({ top: 0 }); },
      error: (e) => { this.submitting.set(false); this.error.set(errorMessage(e)); },
    });
  }
}
