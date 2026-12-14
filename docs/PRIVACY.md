# Confidentialité

> Contenu à valider par une personne responsable avant publication comme document définitif.

## Principes

- **Aucun traçage** : pas d'outil d'analyse, pas de publicité, pas de cookie.
- **Aucun compte** : rien n'est envoyé sur vous à un serveur.
- **Données sur l'appareil** : favoris, archives, cache et réglages restent dans le navigateur (IndexedDB et `localStorage`).

## Réseau

- Le navigateur n'appelle que le site NewsScope lui-même (`/api/news`).
- C'est le Worker NewsScope qui télécharge les flux RSS des rédactions ; les sites des rédactions
  ne reçoivent pas vos requêtes de lecture du flux.
- Ouvrir un article (« Lire l'article sur … ») vous emmène sur le site de la rédaction, soumis à sa propre politique.
- Les images des cartes sont chargées directement depuis les serveurs des rédactions, qui voient donc votre adresse IP.

## Liens nettoyés

Les paramètres de suivi sont retirés des liens : `utm_*`, `at_*`, `xtor`, `fbclid`, `gclid`, `cmpid`, `ref`.

## Effacement

Onglet **Favoris** : « Vider le cache » supprime le cache des articles ; « Tout effacer… » supprime aussi
favoris et archives (après confirmation).
