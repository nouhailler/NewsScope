# Changelog — NewsScope Wire

## V3 — 14 décembre 2026 : « le flux récupère enfin des dépêches »

### Corrigé
- **Requêtes GDELT invalides.** La V2 envoyait `… AND ("mot")`, des parenthèses imbriquées pour les thèmes
  et des mots de 2 lettres (`AI`, `Fed`). GDELT répond alors par un message texte (HTTP 200) au lieu de JSON,
  ce qui s'affichait comme « JSON invalide » / erreur proxy. Les requêtes respectent désormais la syntaxe GDELT :
  ET implicite (espace), `OR` uniquement entre parenthèses non imbriquées, exclusion par `-mot`, termes ≥ 3 caractères.
- **Filtres par défaut quasi vides.** Agences seules + langue FR + 2 thèmes : reuters.com / bloomberg.com / afp.com
  sont peu indexés par GDELT et publient surtout en anglais. Nouveau défaut : agences + presse internationale,
  toutes langues, sans thème, filtre strict d'agences désactivé, 50 articles par lot.
- **Langue des articles** : GDELT renvoie `French` ; la V2 testait `fra` et classait tout en anglais.
- **Tri « Pertinence »** : utilisait `ToneDesc` (tri par tonalité) → `HybridRel`.
- **Erreurs de syntaxe GDELT** : relayées avec le message GDELT (HTTP 400, catégorie `QUERY_REJECTED`)
  au lieu d'un 502 « JSON invalide ». Réponse vide `{}` traitée comme 0 article ; JSON amont malformé réparé si possible.
- **Cooldown 5 s** : un rafraîchissement trop rapproché attend son créneau (≤ 12 s) au lieu d'afficher une erreur 429 locale.
  Côté proxy Node / Vite, les requêtes sont mises en file (≤ 15 s) au lieu d'être rejetées ; requêtes identiques fusionnées.
- **Timeouts** : 20 s vers GDELT (proxy), 40 s côté client (GDELT est souvent lent).
- **`package-lock.json`** resynchronisé avec `package.json` (`npm ci` échouait, donc la CI aussi).

### Ajouté
- **Périmètre des sources** (Filtres) : « Agences + presse » (défaut), « Agences seules », « Toutes sources ».
- **Bouton « Élargir »** dans l'état vide du flux : agences → presse → toutes sources, langue « toutes », fenêtre ≥ 3 jours.
- **Bouton « Afficher toutes les sources reçues »** quand le filtre strict d'agences masque tous les articles.
- **Auto-actualisation** toutes les 5 minutes (interrupteur dans le bandeau, mémorisé, suspendue onglet masqué).
- **Filtres persistés** : les derniers filtres appliqués sont restaurés au rechargement (`localStorage`).
- **Avertissements de requête** : termes ignorés ou repli de périmètre affichés dans Filtres et dans le flux.
- Titres de presse reconnus (Le Monde, AP, BBC…) étiquetés « Presse » au lieu de « source tierce non vérifiée ».
- Le serveur de dev Vite utilise le même cœur de proxy que la production.

### Supprimé
- Opérateurs `AND` et `near:10` de la barre d'opérateurs (non valides dans GDELT DOC 2.0 sous cette forme).
