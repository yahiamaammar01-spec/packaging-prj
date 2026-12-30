import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { AuthResponse, User } from '../models/api.models';
import { Api } from './api';

const TOKEN_KEY = 'ef_token';

@Injectable({ providedIn: 'root' })
export class Auth {
  private api = inject(Api);
  private router = inject(Router);

  readonly user = signal<User | null>(null);
  readonly ready = signal(false);
  readonly isLoggedIn = computed(() => this.user() !== null);
  readonly isStaff = computed(() => ['admin', 'staff'].includes(this.user()?.role ?? ''));
  readonly isAdmin = computed(() => this.user()?.role === 'admin');
  readonly isApprovedBusiness = computed(() => this.user()?.business_profile?.status === 'approved');

  get token(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  }

  /** Called once at startup: restores the session if a token is stored. */
  init(): Promise<void> {
    if (!this.token) {
      this.ready.set(true);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.api.get<User>('/auth/me').subscribe({
        next: (u) => { this.user.set(u); this.ready.set(true); resolve(); },
        error: () => { localStorage.removeItem(TOKEN_KEY); this.ready.set(true); resolve(); },
      });
    });
  }

  login(email: string, password: string): Observable<AuthResponse> {
    return this.api.post<AuthResponse>('/auth/login', { email, password }).pipe(tap((r) => this.store(r)));
  }

  register(payload: unknown): Observable<AuthResponse> {
    return this.api.post<AuthResponse>('/auth/register', payload).pipe(tap((r) => this.store(r)));
  }

  refresh(): void {
    this.api.get<User>('/auth/me').subscribe((u) => this.user.set(u));
  }

  logout(redirect = true): void {
    localStorage.removeItem(TOKEN_KEY);
    this.user.set(null);
    if (redirect) this.router.navigateByUrl('/');
  }

  private store(r: AuthResponse): void {
    localStorage.setItem(TOKEN_KEY, r.access_token);
    this.user.set(r.user);
  }
}
