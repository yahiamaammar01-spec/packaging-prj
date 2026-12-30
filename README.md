# Eco Film — plateforme e-commerce emballages (B2C + B2B)

Boutique en ligne et back-office pour Eco Film : vente au détail et en gros, prix dégressifs, comptes professionnels validés,
prix négociés par client, demandes de devis sur mesure, import/export du catalogue. Interface FR / AR (RTL) / EN, devise TND.

| Élément | Technologie |
|---|---|
| Frontend | Angular 22 (standalone, signals, SCSS) — `frontend/` |
| Backend | FastAPI, SQLAlchemy 2, Alembic, Pydantic 2, JWT, Argon2 — `backend/` |
| Base de données | PostgreSQL 17 (Docker) — SQLite possible en développement local |
| Déploiement | Docker Compose (db + backend + frontend nginx) |

## URLs

| Service | URL |
|---|---|
| Boutique | http://localhost:4200 |
| Back-office | http://localhost:4200/admin |
| API | http://localhost:8000/api/v1 |
| Documentation API (Swagger) | http://localhost:8000/docs |
| PostgreSQL | localhost:5432 |

## Démarrage avec Docker (recommandé)

Prérequis sous Windows : WSL 2. Dans un terminal **administrateur** : `wsl --install`, puis redémarrer, puis lancer Docker Desktop.

```powershell
Copy-Item .env.example .env   # puis remplacer toutes les valeurs CHANGE_ME
docker compose up --build
```

Au démarrage, le backend applique les migrations Alembic, exécute le seed (catégories, attributs, modes de livraison, compte admin
défini par `FIRST_ADMIN_EMAIL` / `FIRST_ADMIN_PASSWORD`) puis lance l'API. `SEED_DEMO_PRODUCTS=true` ajoute 8 produits de démonstration
(SKU `DEMO-*`, marqués « à vérifier ») — à laisser à `false` en production.

## Démarrage local sans Docker

Backend (Python 3.12) :

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
# créer backend\.env : DATABASE_URL, JWT_SECRET (32+ caractères), CORS_ORIGINS, FIRST_ADMIN_EMAIL, FIRST_ADMIN_PASSWORD
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m app.seed --demo
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Frontend (Node 22+) — `ng serve` relaie `/api` et `/media` vers le port 8000 (`proxy.conf.json`) :

```powershell
cd frontend
npm install
npx ng serve
```

> **Windows avec Smart App Control** : si le build échoue avec « Cannot find native binding » / « An Application Control policy has
> blocked this file », installez la version WebAssembly du bundler et activez-la :
> `npm install --no-save --force @rolldown/binding-wasm32-wasi@1.3.1` puis `$env:NAPI_RS_FORCE_WASI='1'` avant `ng serve` / `ng build`.

## Tests

```powershell
cd backend;  .\.venv\Scripts\python.exe -m pytest      # API : prix, MOQ, stock, commandes, devis, import, sécurité
cd frontend; npx ng test --watch=false                 # unitaires Angular
cd frontend; npm run e2e                               # bout en bout (Playwright)
```

Les tests de bout en bout (`frontend/e2e/`) démarrent **leur propre** backend (base SQLite neuve `backend/e2e.db`, port 8010,
compte admin de test défini dans `e2e/env.mjs`) et leur propre `ng serve` (port 4210) : ils ne touchent jamais la base de
développement ni la production. Navigateur : Microsoft Edge installé sur le poste (`PW_CHANNEL=chromium` pour utiliser
Chromium après `npx playwright install chromium`). Rapport HTML : `npm run e2e:report` ; mode interactif : `npm run e2e:ui`.

Parcours couverts : catalogue, recherche, catégories, prix dégressifs et conditionnements, panier, commande invité,
suivi de commande (e-mail absent de l'URL), MOQ et prix imposés par le serveur, demande de devis avec fichier, inscription
et commande client, annulation, compte professionnel et prix de gros après validation, interdiction d'accès admin aux clients,
connexion admin, workflow de commande avec restitution du stock, création et publication de produit, ajustement de stock,
import CSV (aperçu puis confirmation), devis complet (offre → envoi → acceptation → conversion en commande), arabe RTL et anglais.

## Règles métier implémentées

- **Prix calculés côté serveur uniquement** (le navigateur n'envoie que produit, conditionnement et quantité). Prix unitaire =
  le plus avantageux entre prix détail/promo, prix gros (pros approuvés), palier dégressif applicable et prix négocié client.
- **MOQ, pas de commande et stock** vérifiés par l'API. Une commande réserve le stock ; l'annulation le restitue ; l'expédition le consomme.
- **Commandes figées** : chaque ligne conserve nom, SKU, prix et quantités au moment de l'achat. Historique de statuts conservé.
- **Devis** : reçu → en étude → offre préparée → envoyée → acceptée/refusée/expirée → convertie en commande. L'offre n'est visible
  par le client qu'après envoi. Les fichiers joints sont stockés hors de l'espace public.
- **Suppression douce** : produits archivés (restaurables) ; suppression définitive refusée si le produit figure dans une commande ;
  clients désactivés et non supprimés ; catégories contenant des produits désactivées.
- **Import** en deux étapes (aperçu puis confirmation explicite) ; cellule vide = valeur existante conservée ; produit sans prix
  importé en brouillon « à vérifier ». Journal d'audit des actions d'administration.

## Guide d'import du catalogue

1. Back-office → **Import / export** → télécharger le **modèle XLSX** (ou exporter le catalogue actuel).
2. Une ligne par produit, identifiée par le **SKU**. Colonnes reconnues (FR/EN, sans accents ni majuscules) : nom, sku, catégorie,
   prix détail, prix gros, prix promo, moq, stock, matière, couleur, dimensions, épaisseur, description, statut, paliers…
3. Choisir le mode (créer + mettre à jour, créer seulement, mettre à jour seulement) → **Analyser** : l'aperçu montre pour chaque
   ligne l'action prévue, les erreurs, les avertissements et le détail des champs modifiés (ancienne → nouvelle valeur).
4. **Confirmer et importer**. Le rapport final liste créations, mises à jour et échecs.

Sauvegardez la base avant un import volumineux : `docker compose exec db pg_dump -U ecofilm ecofilm > sauvegarde.sql`.

## Maintenance

- Modifications de schéma : `alembic revision --autogenerate -m "..."` puis `alembic upgrade head` (jamais de modification manuelle).
- Sauvegarde : `pg_dump` (ci-dessus). Restauration : `psql -U ecofilm ecofilm < sauvegarde.sql` (après confirmation : écrase les données).
- Images produits : volume `uploads` (`/media/products`). Fichiers de devis : stockage privé, téléchargeables uniquement par l'équipe.
- Secrets : uniquement dans `.env` (jamais dans le code ni dans Git).

## À compléter par l'entreprise avant la mise en ligne

Paramètres (back-office → Paramètres) : téléphone, WhatsApp, e-mail, adresse, horaires, réseaux sociaux, **taux de TVA et affichage
TTC/HT** (actuellement 0 % — à valider avec le comptable), **tarifs de livraison** (actuellement 0 TND = affiché « Gratuite »),
témoignages réels. Remplacer les produits `DEMO-*` par le catalogue réel (prix, stocks, dimensions, matières confirmés).
Faire relire les CGV et la politique de confidentialité (textes génériques).
