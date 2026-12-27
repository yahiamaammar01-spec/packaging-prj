import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ContactMessage, Page } from '../../core/models/api.models';
import { AdminApi } from '../../core/services/admin-api';
import { errorMessage } from '../../core/services/api';
import { ToastService } from '../../core/services/toast';
import { Pagination } from '../../shared/components/ui';

@Component({
  selector: 'app-admin-messages',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, DatePipe, Pagination],
  template: `
    <div class="row head"><h1>Messages de contact</h1><span class="spacer"></span>
      <label class="check small"><input type="checkbox" [(ngModel)]="unread" (ngModelChange)="load(1)" /> Non lus uniquement</label></div>
    @if (page(); as p) {
      <div class="stack">
        @for (m of p.items; track m.id) {
          <article class="card card-pad msg" [class.unread]="!m.is_read">
            <div class="row"><strong>{{ m.subject }}</strong><span class="spacer"></span><span class="muted small">{{ m.created_at | date: 'dd/MM/yyyy HH:mm' }}</span></div>
            <div class="muted small">{{ m.name }}@if (m.company_name) { · {{ m.company_name }} } · <a [href]="'mailto:' + m.email">{{ m.email }}</a>@if (m.phone) { · <a [href]="'tel:' + m.phone">{{ m.phone }}</a> }</div>
            <p>{{ m.message }}</p>
            <button class="btn btn-light btn-sm" (click)="toggle(m)">{{ m.is_read ? 'Marquer non lu' : 'Marquer comme lu' }}</button>
          </article>
        } @empty { <p class="muted">Aucun message.</p> }
      </div>
      <app-pagination [page]="p.page" [pages]="p.pages" (go)="load($event)" />
    } @else { <div class="spinner"></div> }
  `,
  styles: `.head { margin-bottom: 14px; h1 { margin: 0; } } .msg p { white-space: pre-line; margin: 10px 0; } .unread { border-inline-start: 4px solid var(--brand-500); }`,
})
export class AdminMessages {
  private api = inject(AdminApi);
  private toast = inject(ToastService);
  readonly page = signal<Page<ContactMessage> | null>(null);
  unread = false;
  private current = 1;
  constructor() { this.load(1); }
  load(n: number): void {
    this.current = n;
    this.api.messages({ unread: this.unread || null, page: n }).subscribe({ next: (p) => this.page.set(p), error: (e) => this.toast.error(errorMessage(e)) });
  }
  toggle(m: ContactMessage): void {
    this.api.markMessage(m.id, !m.is_read).subscribe({ next: () => this.load(this.current), error: (e) => this.toast.error(errorMessage(e)) });
  }
}
