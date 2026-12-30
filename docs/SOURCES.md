# Sources

NewsScope n'affiche que des **flux RSS publics**, que les rédactions publient pour être lus par des
lecteurs de flux. Seuls le titre, un court résumé, la date, l'image d'illustration et le lien sont affichés ;
l'article complet se lit sur le site de la rédaction.

| Source | Langue | Flux |
| --- | --- | --- |
| Le Monde | fr | https://www.lemonde.fr/rss/une.xml |
| franceinfo | fr | https://www.francetvinfo.fr/titres.rss |
| France 24 | fr | https://www.france24.com/fr/rss |
| RFI | fr | https://www.rfi.fr/fr/rss |
| Le Figaro | fr | https://www.lefigaro.fr/rss/figaro_actualites.xml |
| BBC News | en | https://feeds.bbci.co.uk/news/world/rss.xml |
| The Guardian | en | https://www.theguardian.com/world/rss |
| Al Jazeera | en | https://www.aljazeera.com/xml/rss/all.xml |
| DW | en | https://rss.dw.com/rdf/rss-en-all |
| New York Times | en | https://rss.nytimes.com/services/xml/rss/nyt/World.xml |

À vérifier : ces URL n'ont pas pu être testées depuis l'environnement de développement. L'état réel de
chaque flux est visible dans l'onglet **Sources** et dans la réponse de `/api/news`.

## Ajouter vos propres flux

Onglet **Sources**, section **Mes flux** :

| Action | Comment |
| --- | --- |
| Ajouter un lien | Coller l'adresse d'un flux RSS ou Atom (`https://` facultatif, `feed://` accepté), puis **Ajouter**. Une adresse de site (page HTML) fonctionne aussi si la page annonce son flux (`<link rel="alternate" type="application/rss+xml">`). Le flux est vérifié avant l'ajout. |
| Importer un fichier OPML | **Importer un fichier OPML** : fichier `.opml` exporté d'un autre lecteur (Feedly, Inoreader, NetNewsWire, Thunderbird…). Les dossiers sont aplatis ; doublons et adresses refusées sont ignorés et comptés. Les flux importés ne sont pas vérifiés un à un : leur état s'affiche à l'actualisation suivante. Fichier de 2 Mo au plus. |
| Exporter | **Exporter en OPML** : télécharge `newsscope-sources.opml` avec les sources par défaut et vos flux. |
| Langue | Choix **Automatique** (d'après `<language>` du flux ; français s'il ne l'indique pas), **Français** ou **Anglais**. Pour l'import OPML, « Automatique » utilise l'attribut `language` s'il existe, sinon le français. Le bouton `FR` / `EN` de chaque flux change sa langue ensuite. |
| Masquer / retirer | L'interrupteur masque le flux ; la corbeille le retire de la liste. |

Limites et règles :

- 50 flux personnels au plus (chaque flux est une requête à chaque actualisation).
- Adresses `http` ou `https` publiques uniquement : réseau local (`localhost`, `192.168.x.x`, `10.x.x.x`,
  `*.local`…), ports autres que 80/443 et adresses avec identifiants sont refusés.
- Flux de 3 Mo au plus, délai de 8 s, 30 articles gardés par flux.
- Les langues autres que le français et l'anglais sont rangées selon votre choix (le filtre de langue ne
  connaît que ces deux langues).
- Les flux encodés autrement qu'en UTF-8 (ex. ISO-8859-1) peuvent afficher des accents incorrects. À vérifier.

Messages possibles : « adresse invalide ou non autorisée », « aucun flux RSS ou Atom trouvé à cette adresse »,
« flux vide ou illisible », « flux trop volumineux », « site injoignable », « délai dépassé (8 s) »,
« HTTP 403 / 404 / … », « Ce flux fait déjà partie de vos sources ».

## Agences de presse

Reuters, Bloomberg et l'AFP ne proposent pas de flux public gratuit (accès sur abonnement professionnel).
Leurs dépêches sont souvent reprises, avec mention, par les rédactions ci-dessus.

## Conditions d'utilisation

Chaque rédaction fixe ses propres conditions d'usage de ses flux. Un usage personnel ou non commercial est
l'usage prévu ; pour une diffusion publique ou commerciale, vérifier les conditions de chaque site.
Point juridique à valider.
