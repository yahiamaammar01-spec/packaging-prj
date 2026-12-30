import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Footer } from './footer';
import { Header } from './header';

@Component({
  selector: 'app-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, Header, Footer],
  template: `<app-header /><main><router-outlet /></main><app-footer />`,
  styles: `:host { display: flex; flex-direction: column; min-height: 100vh; } main { flex: 1; }`,
})
export class Shell {}
