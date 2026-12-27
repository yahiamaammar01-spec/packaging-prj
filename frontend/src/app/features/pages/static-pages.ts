import { ChangeDetectionStrategy, Component, Directive, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { Shop } from '../../core/services/shop';
import { Icon } from '../../shared/components/icon';

type Lang = 'fr' | 'en' | 'ar';
type Doc = { h: string; p: string }[];

/**
 * Legal pages are generic templates. They intentionally contain no invented company facts:
 * company name / contact data come from admin Settings and the text must be reviewed by the business.
 */
const TERMS: Record<Lang, Doc> = {
  fr: [
    { h: 'Objet', p: 'Les présentes conditions régissent les ventes réalisées sur ce site, auprès de clients particuliers et professionnels.' },
    { h: 'Prix', p: 'Les prix sont exprimés en dinars tunisiens (TND). Les tarifs dégressifs et professionnels sont calculés automatiquement selon la quantité et le type de compte. Le prix applicable est celui confirmé au moment de la commande.' },
    { h: 'Commandes', p: 'Toute commande est soumise à la disponibilité des produits et aux quantités minimales indiquées sur chaque fiche. Une confirmation est envoyée après validation.' },
    { h: 'Paiement', p: 'Le paiement s’effectue à la livraison, sauf accord différent mentionné sur un devis.' },
    { h: 'Livraison', p: 'Les délais et frais de livraison sont indiqués lors de la commande. Ils peuvent varier selon la destination et le volume.' },
    { h: 'Produits personnalisés', p: 'Les produits personnalisés font l’objet d’un devis préalable. Les quantités, délais et prix définitifs sont confirmés dans le devis accepté.' },
    { h: 'Réclamations', p: 'Toute réclamation doit être adressée via la page Contact dans les meilleurs délais après réception.' },
  ],
  en: [
    { h: 'Scope', p: 'These terms govern sales made on this website to individual and business customers.' },
    { h: 'Prices', p: 'Prices are in Tunisian dinars (TND). Volume and business prices are computed automatically from quantity and account type. The applicable price is the one confirmed when the order is placed.' },
    { h: 'Orders', p: 'Orders are subject to product availability and to the minimum quantities shown on each product page. A confirmation is sent once validated.' },
    { h: 'Payment', p: 'Payment is made on delivery unless otherwise agreed in a quotation.' },
    { h: 'Delivery', p: 'Delivery times and fees are shown at checkout and may vary with destination and volume.' },
    { h: 'Custom products', p: 'Custom products require a prior quotation. Final quantities, lead times and prices are those of the accepted quotation.' },
    { h: 'Claims', p: 'Claims should be sent through the Contact page as soon as possible after delivery.' },
  ],
  ar: [
    { h: 'الموضوع', p: 'تنظم هذه الشروط عمليات البيع التي تتم عبر هذا الموقع للحرفاء الخواص والمهنيين.' },
    { h: 'الأسعار', p: 'الأسعار بالدينار التونسي. تُحتسب أسعار الكميات والأسعار المهنية آليًا حسب الكمية ونوع الحساب. السعر المعتمد هو المؤكد عند الطلب.' },
    { h: 'الطلبات', p: 'تخضع الطلبات لتوفر المنتجات وللحد الأدنى للكمية المبين في كل صفحة منتج.' },
    { h: 'الدفع', p: 'يتم الدفع عند الاستلام ما لم يُتفق على خلاف ذلك في عرض السعر.' },
    { h: 'التوصيل', p: 'تُعرض آجال ومصاريف التوصيل عند الطلب وقد تختلف حسب الوجهة والحجم.' },
    { h: 'المنتجات المخصصة', p: 'تتطلب المنتجات المخصصة عرض سعر مسبقًا، والكميات والآجال والأسعار النهائية هي الواردة في العرض المقبول.' },
    { h: 'الشكاوى', p: 'تُرسل الشكاوى عبر صفحة الاتصال في أقرب الآجال بعد الاستلام.' },
  ],
};

const PRIVACY: Record<Lang, Doc> = {
  fr: [
    { h: 'Données collectées', p: 'Nous collectons les informations nécessaires au traitement des commandes et devis : nom, coordonnées, adresse de livraison, informations d’entreprise et fichiers transmis.' },
    { h: 'Utilisation', p: 'Ces données servent uniquement à traiter vos commandes, devis et demandes, et à gérer votre compte. Elles ne sont pas vendues à des tiers.' },
    { h: 'Sécurité', p: 'Les mots de passe sont chiffrés et les fichiers de devis sont stockés dans un espace non public, accessible uniquement à l’équipe autorisée.' },
    { h: 'Vos droits', p: 'Vous pouvez demander l’accès, la rectification ou la suppression de vos données via la page Contact.' },
    { h: 'Cookies', p: 'Le site utilise le stockage local du navigateur uniquement pour conserver votre panier, votre langue et votre session.' },
  ],
  en: [
    { h: 'Data collected', p: 'We collect what is needed to process orders and quotations: name, contact details, delivery address, company information and uploaded files.' },
    { h: 'Use', p: 'This data is only used to process your orders, quotations and requests and to manage your account. It is not sold to third parties.' },
    { h: 'Security', p: 'Passwords are hashed and quotation files are stored privately, accessible only to authorised staff.' },
    { h: 'Your rights', p: 'You may request access, correction or deletion of your data through the Contact page.' },
    { h: 'Cookies', p: 'The site only uses browser local storage to keep your cart, language and session.' },
  ],
  ar: [
    { h: 'البيانات المجمعة', p: 'نجمع المعلومات اللازمة لمعالجة الطلبات وعروض الأسعار: الاسم، بيانات الاتصال، عنوان التوصيل، معلومات الشركة والملفات المرسلة.' },
    { h: 'الاستعمال', p: 'تُستعمل هذه البيانات فقط لمعالجة طلباتك وعروضك وإدارة حسابك، ولا تُباع لأي طرف.' },
    { h: 'الأمان', p: 'كلمات المرور مشفرة وملفات عروض الأسعار محفوظة في مساحة غير عامة.' },
    { h: 'حقوقك', p: 'يمكنك طلب الاطلاع على بياناتك أو تصحيحها أو حذفها عبر صفحة الاتصال.' },
    { h: 'ملفات تعريف الارتباط', p: 'يستعمل الموقع التخزين المحلي للمتصفح فقط لحفظ السلة واللغة والجلسة.' },
  ],
};

const ABOUT: Record<Lang, Doc> = {
  fr: [
    { h: 'Notre activité', p: 'Eco Film accompagne les commerces, restaurants, industriels et revendeurs avec une gamme d’emballages : films étirables, cartons, sacs, emballages alimentaires et jetables, accessoires.' },
    { h: 'Vente au détail et en gros', p: 'Commandez à l’unité ou en volume : les prix dégressifs s’appliquent automatiquement, et les comptes professionnels validés accèdent à des tarifs dédiés.' },
    { h: 'Sur mesure', p: 'Pour un format, une impression ou une quantité spécifique, envoyez une demande de devis : notre équipe étudie votre besoin et vous répond avec une offre détaillée.' },
  ],
  en: [
    { h: 'What we do', p: 'Eco Film supplies shops, restaurants, manufacturers and resellers with packaging: stretch film, boxes, bags, food and disposable packaging, accessories.' },
    { h: 'Retail and wholesale', p: 'Order by the unit or in volume: tiered prices apply automatically and approved business accounts get dedicated pricing.' },
    { h: 'Custom work', p: 'For a specific size, print or quantity, send a quotation request and our team will reply with a detailed offer.' },
  ],
  ar: [
    { h: 'نشاطنا', p: 'ترافق إيكو فيلم المحلات والمطاعم والمصانع والموزعين بتشكيلة من مواد التغليف: الأفلام المطاطية، الكراتين، الأكياس، تغليف المواد الغذائية والمواد ذات الاستعمال الواحد.' },
    { h: 'بالتفصيل وبالجملة', p: 'اطلب بالوحدة أو بالكمية: تُطبق أسعار الكميات آليًا وتتمتع الحسابات المهنية المعتمدة بأسعار خاصة.' },
    { h: 'حسب الطلب', p: 'لمقاس أو طباعة أو كمية خاصة، أرسل طلب عرض سعر وسيرد فريقنا بعرض مفصل.' },
  ],
};

const DOC_TEMPLATE = `
    <div class="container doc">
      <div class="page-head"><h1>{{ titleKey | t }}</h1></div>
      <article class="card card-pad">
        @for (s of sections(); track s.h) { <h2>{{ s.h }}</h2><p>{{ s.p }}</p> }
        <p class="muted small">{{ shop.settings()?.company_name || 'Eco Film' }} — <a routerLink="/contact">{{ 'nav.contact' | t }}</a></p>
      </article>
    </div>`;
const DOC_STYLES = `.doc { max-width: 860px; } h2 { font-size: 1.1rem; margin-top: 20px; } h2:first-child { margin-top: 0; } p { color: var(--ink-700); }`;
@Directive()
export abstract class DocPage {
  readonly shop = inject(Shop);
  protected i18n = inject(I18n);
  abstract titleKey: string;
  abstract docs: Record<Lang, Doc>;
  readonly sections = computed(() => this.docs[(this.i18n.lang() as Lang) ?? 'fr'] ?? this.docs.fr);
}

@Component({ selector: 'app-terms', changeDetection: ChangeDetectionStrategy.OnPush, imports: [TranslatePipe, RouterLink], template: DOC_TEMPLATE, styles: DOC_STYLES })
export class Terms extends DocPage { titleKey = 'terms.title'; docs = TERMS; }

@Component({ selector: 'app-privacy', changeDetection: ChangeDetectionStrategy.OnPush, imports: [TranslatePipe, RouterLink], template: DOC_TEMPLATE, styles: DOC_STYLES })
export class Privacy extends DocPage { titleKey = 'privacy.title'; docs = PRIVACY; }

@Component({
  selector: 'app-about',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, RouterLink, Icon],
  template: `
    <div class="container doc">
      <div class="page-head about-head">
        <img src="brand/logo-full.png" alt="Eco Film" />
        <h1>{{ 'about.title' | t }}</h1>
        @if (shop.settings()?.company_description) { <p class="lead">{{ shop.settings()!.company_description }}</p> }
      </div>
      <div class="grid grid-3">
        @for (s of sections(); track s.h; let i = $index) {
          <article class="card card-pad"><app-icon [name]="['box', 'layers', 'brush'][i] ?? 'box'" [size]="28" class="ic" /><h2>{{ s.h }}</h2><p>{{ s.p }}</p></article>
        }
      </div>
      <div class="row cta"><a class="btn" routerLink="/catalogue">{{ 'nav.catalog' | t }}</a><a class="btn btn-outline" routerLink="/devis">{{ 'nav.quote' | t }}</a></div>
    </div>
  `,
  styles: `.doc { max-width: 1100px; } .about-head { text-align: center; img { max-width: 360px; width: 80%; } } .lead { max-width: 680px; margin: 0 auto; color: var(--ink-700); }
    h2 { font-size: 1.1rem; } p { color: var(--ink-700); } .ic { color: var(--brand-600); } .cta { justify-content: center; margin-top: 28px; }`,
})
export class About extends DocPage { titleKey = 'about.title'; docs = ABOUT; }

@Component({
  selector: 'app-faq',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, RouterLink],
  template: `
    <div class="container doc">
      <div class="page-head"><h1>{{ 'faq.title' | t }}</h1></div>
      <div class="stack">
        @for (n of items; track n) {
          <details class="card">
            <summary>{{ 'faq.q' + n | t }}</summary>
            <p>{{ 'faq.a' + n | t }}</p>
          </details>
        }
      </div>
      <p class="muted" style="margin-top:20px"><a routerLink="/contact">{{ 'nav.contact' | t }}</a></p>
    </div>
  `,
  styles: `.doc { max-width: 860px; } details { padding: 0 20px; } summary { cursor: pointer; padding: 16px 0; font: 700 1rem var(--font-display); list-style-position: inside; }
    details p { margin: 0 0 16px; color: var(--ink-700); }`,
})
export class Faq { readonly items = [1, 2, 3, 4, 5, 6]; }

@Component({
  selector: 'app-not-found',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe],
  template: `<div class="container section center"><h1 style="font-size:4rem;color:var(--brand-600)">404</h1><p class="muted">{{ 'product.not_found' | t }}</p><a class="btn" routerLink="/">{{ 'nav.home' | t }}</a></div>`,
})
export class NotFound {}

