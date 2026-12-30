import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/i18n';
import { errorMessage } from '../../core/services/api';
import { Auth } from '../../core/services/auth';
import { CartService } from '../../core/services/cart';

@Component({
  selector: 'app-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe],
  template: `
    <div class="auth-wrap">
      <form class="card card-pad auth" [formGroup]="form" (ngSubmit)="submit()">
        <img src="brand/logo-mark.png" alt="" width="44" height="54" />
        <h1>{{ 'auth.login' | t }}</h1>
        <div class="field"><label for="e">{{ 'auth.email' | t }}</label><input id="e" class="input" type="email" formControlName="email" autocomplete="email" /></div>
        <div class="field"><label for="p">{{ 'auth.password' | t }}</label><input id="p" class="input" type="password" formControlName="password" autocomplete="current-password" /></div>
        @if (error()) { <div class="alert alert-error small">{{ error() }}</div> }
        <button class="btn btn-lg btn-block" [disabled]="loading()">{{ 'auth.login' | t }}</button>
        <p class="center small muted">{{ 'auth.no_account' | t }} <a routerLink="/inscription" [queryParams]="{ redirect: redirect() }">{{ 'auth.register' | t }}</a></p>
      </form>
    </div>
  `,
  styleUrl: './auth.scss',
})
export class Login {
  readonly redirect = input<string>('');
  private fb = inject(FormBuilder);
  private auth = inject(Auth);
  private cart = inject(CartService);
  private router = inject(Router);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly form = this.fb.nonNullable.group({ email: ['', [Validators.required, Validators.email]], password: ['', Validators.required] });

  submit(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.loading.set(true);
    this.error.set(null);
    const { email, password } = this.form.getRawValue();
    this.auth.login(email, password).subscribe({
      next: (r) => {
        this.cart.load().subscribe(); // merges the guest cart into the account cart
        const fallback = ['admin', 'staff'].includes(r.user.role) ? '/admin' : '/compte';
        this.router.navigateByUrl(this.redirect() || fallback);
      },
      error: (e) => { this.loading.set(false); this.error.set(errorMessage(e)); },
    });
  }
}
