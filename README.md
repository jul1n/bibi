# Bibi — Lecteur EPUB personnel (`jul1n/bibi`)

🇫🇷 **Français** | 🇬🇧 [English version](README.en.md)

Fork modernisé, sécurisé et allégé de [Bibi v1.2.0](https://github.com/satorumurmur/bibi) conçu pour un usage personnel auto-hébergé : bibliothèque PHP avec miniatures, PWA 100 % hors-ligne, thèmes de lecture, police accessible auto-hébergée, annotations exportables et import/nettoyage d'EPUB côté serveur, tout en conservant le streaming HTTP progressif (`on-the-fly`).


## 🔊 Nouveau : la lecture à voix haute

Bibi lit maintenant le livre à voix haute avec les voix déjà présentes sur l'appareil, sans compte et sans service en ligne. La phrase lue est surlignée et les pages tournent toutes seules.

<table>
  <tr>
    <td width="66%"><img alt="Lecture à voix haute sur PC : la phrase lue est surlignée, le lecteur flotte au-dessus du texte" src="docs/images/lecture-voix-haute-pc.png"></td>
    <td width="34%"><img alt="Mode plein écran sur téléphone : couverture du livre, phrase en cours et gros boutons" src="docs/images/lecture-voix-haute-mobile.png"></td>
  </tr>
  <tr>
    <td align="center"><sub>Sur PC : la phrase lue est surlignée</sub></td>
    <td align="center"><sub>Sur téléphone : le mode plein écran</sub></td>
  </tr>
</table>

* **Les meilleures voix d'abord.** Bibi classe les voix par mots-clés, car leurs noms changent selon l'appareil : voix *Multilingual* et *Natural* d'Edge, voix *Premium* et *Enhanced* d'iOS et de macOS, voix Samsung et voix réseau de Google. Le bouton **🗣 Voix suivante** fait essayer la suivante.
* **Un lecteur qui ne gêne pas.** Le panneau est semi-transparent et se déplace avec la poignée ⠿, ou au clavier. Il se réduit à une pastille (▁) ou passe en **plein écran (⛶)**, comme un lecteur audio, avec la couverture du livre.
* **Vitesse ×1,3 par défaut**, de ×0,75 à ×2, et **minuterie de mise en veille** (10 / 20 / 30 min ou fin du chapitre). Bibi retient la vitesse choisie et, pour chaque langue, la voix.
* **Sur Android**, le bouton **❔ Autres voix ?** explique comment installer de meilleures voix dans les réglages du téléphone.
* **Léger :** 40 Ko, soit 16 Ko compressés, chargés seulement au premier appui sur 🔊.

> Les voix proposées dépendent du navigateur. Sur Android, Chrome et Firefox ne donnent qu'une voix par langue : celle choisie dans les réglages de synthèse vocale du téléphone.

## 📊 En un coup d'œil (comparé au Bibi d'origine)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/kpi-fr-dark.svg">
  <img alt="186 failles connues à 0, 14 bugs d'origine corrigés, 68 % de fichiers en moins, lecteur .epub de 467 à 10 Ko" src="docs/images/kpi-fr-light.svg" width="900">
</picture>

---

## 1. Évolutions par rapport à `satorumurmur/bibi`

* **Bibliothèque dynamique (`bibi/bookshelf.php`)** :
  * Indexation automatique des fichiers `.epub` (insensible à la casse) et des dossiers EPUB décompressés dans `bibi-bookshelf/`.
  * Extraction des métadonnées OPF (titre, auteur) et génération de miniatures JPEG (`240px`) mises en cache dans `bibi/covers/` avec purge automatique des fichiers orphelins.
  * Barre d'outils minimaliste en icônes (recherche dépliable, filtres masqués par défaut, tri `⇅` avec toast éphémère, thème, sélecteur de langue en drapeaux SVG, profil, ajout `+`), filtres par état (**Tous / En cours / À lire / Terminés / Hors-ligne**), couvertures épurées (titre, auteur, fine barre de progression et coche discrète `✓` hors-ligne), **carrousel glissable (swipe) des dernières lectures sans miniature** (nom du livre + progression) avec **widget « Reprendre l'écoute »** (mémoire exacte de la phrase audio), **menu contextuel d'actions sur chaque livre** (appui long protégé contre le scroll sur mobile, clic droit bureau, ou `⋮` hors mode PWA installée), **compteur de cache en pied de page**, **téléchargement EPUB** (activable/désactivable par `ENABLE_EPUB_DOWNLOAD` en tête de `bibi-enhancements.js`), **gestion authentifiée** (`bibi/manage-book.php`) et **sauvegarde/restauration du profil (JSON)**.
* **Interface lecteur enrichie (`bibi/resources/scripts/bibi-enhancements.js` & `.css`)** :
  * **Dock minimaliste en 4 icônes (`🔍`, `Aa`, `🔊`, `⋯`) & tap au centre** : un tap au centre de la page affiche/masque toute l'interface (façon Kindle / Apple Books), barre supérieure Bibi allégée (**← Bibliothèque**, **Table des matières**, **Signets**, **Réglages**), et menu `⋯` regroupant *Notes*, *Hors-ligne*, *Télécharger l'EPUB* et *Mode sélection*.
  * **Panneau apparence & typographie unifié (`Aa`)** : **5 thèmes** (Auto, Clair, Sépia, Sombre, **Noir OLED `#000000`**), police (Livre, Atkinson Hyperlegible, Serif, Sans), taille (75 %–175 %), interligne, marges, 1 ou 2 colonnes (sur livres reflotables), **curseur de luminosité nocturne** (50 %–100 %), **temps de lecture restant** (chapitre et livre), **zoom plein écran sur illustrations/schémas** (lightbox) et **raccourcis clavier** (`T`, `N`, `A`, `C`, `D`, `F`, `V`, `?` + aide affichée/masquée sur toute autre touche).
  * **Police accessible auto-hébergée** : **Atkinson Hyperlegible** (`.woff2` latin + latin-ext, 400/700, normal/italique, licence SIL OFL) embarquée localement, sans aucun appel externe à Google Fonts.
  * **Recherche dans le livre** : raccourci **`Ctrl+F` / `⌘F`** ou `F`, surlignage des occurrences et navigation précédent/suivant avec bascule automatique de page en mode paginé (`Bibi.focusOn`).
  * **Surlignages, citations & notes** : 4 couleurs, copie rapide de citation formatée (`« … » — Titre, Auteur`), notes associées, panneau latéral dédié, export **Markdown (`.md`)** et **JSON (`.json`)**.
  * **Démarrage progressif et streaming réactif** : sur les romans reflotables volumineux (> 6 chapitres), Bibi n'affiche et ne charge initialement que les 2 à 3 chapitres autour de la position ouverte avant de télécharger l'archive en un seul `GET` en arrière-plan (`<= 12 Mio`, automatiquement mis en cache dans `bibi-books-v1` pour une ouverture instantanée sans réseau aux visites suivantes) et d'hydrater le reste sans saut de défilement ; les mangas/BD pré-paginés conservent le streaming `206 Range` avec préchargement des 1–2 pages suivantes.
  * **Interface multilingue (12 langues)** dans `__src/bibi/resources/locales/translations.json` (embarqué dans le JS, et chaînes voix dans `bibi-tts.js`) : FR, EN, ZH, ES, HI, AR avec RTL, PT, RU, JA, DE, KO, IT, détection automatique, sélecteur intégré et traduction des menus natifs Bibi.
  * **Lecture à voix haute** (`bibi-tts.js`, chargé à la demande) : voix de l'appareil classées par qualité, surlignage de la phrase lue, pages qui tournent seules, **mode livre audio plein écran inspiré d'Audible** (lancé directement depuis le menu d'un livre ou le widget audio : croix de fermeture en haut à gauche, 3 boutons de lecture centrés, barre inférieure discrète vitesse/veille/voix), **mémoire d'emplacement par livre** (reprise exacte à la phrase près + mini-widget flottant avec `⏮ ▶ ⏭`) et minuterie de mise en veille (10 / 20 / 30 min ou fin de chapitre).
* **PWA 100 % hors-ligne (`bibi/sw.js` & `bibi/manifest.webmanifest`)** :
  * Installation sur mobile/desktop (icônes 192px et 512px, guide iOS intégré) et **raccourcis à l'appui long sur l'icône de l'app** (*Reprendre la lecture*, *Reprendre l'écoute audio*, *Livres hors-ligne*, *En cours de lecture*).
  * Service Worker (`bibi-reader-v51`) précâchant le shell, les extensions (`sanitizer.js`, `on-the-fly.js`, `at-once.js`, worker) et les polices, contournant le cache pour les requêtes `Range` (streaming `206` préservé sur les visites suivantes), et mettant en cache les livres et couvertures consultés ou épinglés hors-ligne (depuis la bibliothèque ou directement dans le lecteur).
* **Import & nettoyage d'EPUB côté serveur (`bibi/sanitize-epub.php`, `bibi/bibi-common.php`)** :
  * Reconditionnement conforme à la spécification EPUB (`mimetype` non compressé en première entrée), suppression des fichiers non référencés par le manifeste OPF, nettoyage DOM des contenus HTML/XHTML/SVG/CSS et réencodage GD des images.

---

## 2. Corrections de sécurité, bugs et accessibilité réalisées

### Sécurité
* **Authentification & CSRF sur `sanitize-epub.php`** : upload serveur **désactivé par défaut** tant qu'aucun jeton (`BIBI_UPLOAD_TOKEN` ou `.bibi-secret.php`) n'est configuré ; validation par jeton serveur + jeton CSRF en session PHP (`hash_equals`).
* **Protection anti Zip-Bomb & Image-Bomb** : plafonds stricts (10 Mo upload, 5 000 entrées max, 20 Mo/entrée, 150 Mo décompressés), lecture streamée bornée (`readZipEntryBounded()`) bloquant aussi les en-têtes ZIP falsifiés, contrôle des dimensions via `getimagesizefromstring()` (max 8000×8000 / 16 MP, retrait des images corrompues ou surdimensionnées) avant décodage GD, et liste blanche binaire (signatures de polices avec respect de `META-INF/encryption.xml`).
* **Sanitization DOM stricte** : remplacement des regex HTML/SVG par un parseur `DOMDocument` (suppression des scripts, iframes, objets, gestionnaires `on*`, URI `javascript:`/`vbscript:`/`data:`, `@import`, `expression()`, URL externes dans `<style>` et `<use>`).
* **Correction des XSS du cœur Bibi (`bibi.heart.js` & `extensions/sanitizer.js`)** : échappement HTML des métadonnées OPF dans `h1` et les couvertures, sanitization DOMPurify des documents de navigation (`nav.xhtml` / `toc.ncx`), mise à jour vers **DOMPurify 3.5.1** (**0 vulnérabilité** sur `npm audit --omit=dev`), blocage de `<meta http-equiv>` et des `<link>` externes.
* **Durcissement serveur & HTTP** : suppression du fallback d'écriture brute dans `bookshelf.php`, protection contre les liens symboliques (`realpath`), écritures atomiques, liste blanche Apache stricte dans `covers/.htaccess` (`^[a-f0-9]{32}\.jpg$`), désactivation PHP dans `covers/` et `bibi-bookshelf/`, CSP durcie sans `'unsafe-inline'`/`'unsafe-eval'` dans `script-src`, ajout de `frame-ancestors 'self'` et HSTS.

### Accessibilité (WCAG / RGAA)
* Attribut `lang` dynamique sur `<html>` et suppression de `maximum-scale=1.0` dans `<meta name="viewport">` pour autoriser le zoom mobile.
* Remplacement des `<label tabindex="0">` et `<div>` cliquables par de vrais `<button>` accessibles au clavier.
* Remplacement de `window.prompt()` / `window.alert()` par une modale accessible (`role="dialog"`, `aria-modal="true"`, piège de focus `Tab`/`Shift+Tab`, fermeture `Échap`, retour du focus).
* Ajout des `aria-label`, `aria-live="polite"`, `:focus-visible` global, `@media (prefers-reduced-motion: reduce)` et amélioration des contrastes en mode calme.

### Corrections de bugs & cohérence
* **Compatibilité EPUB 2 / Calibre** : couverture déclarée par `<meta name="cover">`, textes en UTF-16 ou ISO-8859-1, balises XHTML auto-fermantes (`<div/>`), sommaire NCX sans `spine@toc`, OPF à balises préfixées `opf:`, livre sans langue déclarée (la lecture à voix haute la devine). Côté import, `sanitize-epub.php` ne vide plus les chapitres non UTF-8 et ne supprime plus tout le livre quand l'OPF est préfixé.
* **Build modernisé (`esbuild` + `sass`)** : remplacement complet de Webpack 5, Gulp 5 et BrowserSync par `build/build.mjs` (~0,4 s de build, −521 paquets npm, copie propre des fichiers PHP/Apache/SW/polices, sous-ensemble `MaterialIcons-Regular.woff2` de 1,9 Ko, zéro copie superflue de `translations.json` ni `__samples`).
* **Suppression du délai mobile de 1 234 ms** : démarrage immédiat sur smartphone avec rattrapage conditionnel de hauteur (`window.innerHeight`) pendant 1,6 s si la barre d'adresse s'anime.
* **Service Worker corrigé** : mise en cache effective des réponses réseau (`bookshelf.php`, `covers/`, `.epub`), précâchage résilient (`Promise.allSettled`) et gestion des navigations `?book=...` ; masquage automatique du bouton d'import serveur hors-ligne.
* **Surlignages & lecture** : surlignages scopés par chapitre avec identifiants uniques, non-chevauchement entre les panneaux Recherche et Notes, préservation des caractères RTL/ZWJ et de la transparence PNG dans `sanitize-epub.php`, délégation de la restauration de position au mécanisme natif Bibi (sans conflit de scroll).
* **Cohérence i18n** : harmonisation FR/EN (`← Bibliothèque`, unités `Mo/Ko/o` vs `MB/KB/B`, noms de couleurs traduits, `getPref`/`setPref` unifié).

---

## 3. Taille et sécurité, mesurées (comparé à `satorumurmur/bibi` v1.2.0)

Les mesures de poids ont été prises le 14/12/2026 (les mesures de vitesse datent du 12/12/2026). La référence est l'archive officielle `Bibi-v1.2.0.zip`, la dernière version publiée.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/taille-fr-dark.svg">
  <img alt="Poids des fichiers : dossier bibi 2282 Ko contre 727 Ko, lecteur .epub 467 Ko contre 10 Ko, bibi.js 215 contre 191 Ko, ajouts 179 Ko" src="docs/images/taille-fr-light.svg" width="900">
</picture>

* **Lecteurs de fichiers `.epub` réécrits sans `JSZip` ni WASM.** Le worker `on-the-fly` passe de 467 Ko à 10 Ko et l'extracteur local `at-once.js` passe de 101 Ko à 7 Ko : la décompression est confiée nativement au navigateur (`DecompressionStream`).
* **Poids mort supprimé :** le moteur de secours pour Internet Explorer 11 (796 Ko), les branches `Trident`/`EdgeHTML`/`BibiZine` du cœur, 11 polyfills, les anciens formats de police, 98,5 % de `MaterialIcons` inutilisé (128 Ko → 1,9 Ko) et les extensions inutilisées (`zine.js`, `analytics.js`, `unaccessibilizer.js`).
* **Toutes les nouveautés réunies** (bibliothèque, filtres, sauvegarde profil, panneau typographique, notes, recherche, thèmes, 12 langues, voix + veille…) pèsent 179 Ko. La lecture à voix haute n'est chargée qu'à la demande.
* **Dépendances :** 2 paquets nécessaires au lecteur (`dompurify`, `sml.js`) au lieu de 17, et 3 outils de build (`esbuild`, `sass`, `material-icons`).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/failles-fr-dark.svg">
  <img alt="Failles connues dans les dépendances : 186 dont 22 critiques à l'origine, 0 aujourd'hui" src="docs/images/failles-fr-light.svg" width="900">
</picture>

* `npm audit` relève **186 failles connues** dans les dépendances d'origine, dont 22 critiques et 60 hautes. Il n'en relève **aucune** aujourd'hui, y compris dans les outils de compilation.
* En plus des dépendances, des failles ont été corrigées dans le code de Bibi lui-même. Elles sont détaillées dans la section 2 :
  * **XSS dans le cœur :** titre et couverture lus dans le livre, sommaire, `<meta http-equiv>` ;
  * **import protégé** par jeton et CSRF ;
  * **protection contre les bombes ZIP et images** ;
  * **CSP stricte**.
* **Bugs signalés sur le Bibi d'origine et corrigés ici (14) :** [#150](https://github.com/satorumurmur/bibi/issues/150), [#152](https://github.com/satorumurmur/bibi/issues/152), [#43](https://github.com/satorumurmur/bibi/issues/43), [#97](https://github.com/satorumurmur/bibi/issues/97), [#113](https://github.com/satorumurmur/bibi/issues/113), [#136](https://github.com/satorumurmur/bibi/issues/136), [#153](https://github.com/satorumurmur/bibi/issues/153), [#122](https://github.com/satorumurmur/bibi/issues/122), [#110](https://github.com/satorumurmur/bibi/issues/110), [#126](https://github.com/satorumurmur/bibi/issues/126), [#112](https://github.com/satorumurmur/bibi/issues/112), [#98](https://github.com/satorumurmur/bibi/issues/98), [#118](https://github.com/satorumurmur/bibi/issues/118), [#42](https://github.com/satorumurmur/bibi/issues/42).
* **Demandes de fonctions réalisées (10) :** [#63](https://github.com/satorumurmur/bibi/issues/63), [#144](https://github.com/satorumurmur/bibi/issues/144), [#54](https://github.com/satorumurmur/bibi/issues/54), [#145](https://github.com/satorumurmur/bibi/issues/145), [#50](https://github.com/satorumurmur/bibi/issues/50), [#51](https://github.com/satorumurmur/bibi/issues/51), [#78](https://github.com/satorumurmur/bibi/issues/78), [#101](https://github.com/satorumurmur/bibi/issues/101), [#111](https://github.com/satorumurmur/bibi/issues/111), [#137](https://github.com/satorumurmur/bibi/issues/137).

---

## 4. Vitesse : ce qui est plus rapide, et ce qui ne l'est pas encore

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/vitesse-fr-dark.svg">
  <img alt="Temps d'ouverture : petit livre 2,57 s contre 2,03 s, réouverture 0,79 contre 0,64 s ; gros livre 13 s contre 21,4 s, réouverture 13,2 contre 18,6 s" src="docs/images/vitesse-fr-light.svg" width="900">
</picture>

**Conditions de mesure.** Le même livre est ouvert par les deux versions, servies de la même façon : gzip et cache d'une semaine, comme sur houss.in. Le test tourne dans Chrome, avec un processeur ralenti 4 fois et un réseau mobile à 9 Mbit/s et 60 ms, pour imiter un téléphone. Chaque chiffre est la médiane de 3 essais. Le chrono s'arrête quand Bibi signale le livre ouvert.

* **Petits livres : environ 20 % plus rapide**, à la première ouverture comme aux suivantes.
* **Visites suivantes : rien à retélécharger.** L'application et les livres déjà ouverts sont servis par le cache hors-ligne (service worker), ce que le Bibi d'origine ne fait pas. Bibi marche même sans réseau.
* **Gros livres : plus lent sur téléphone, à corriger.**
  * Un livre de 2 Mo en 86 parties s'ouvre en 21 s, contre 13 s à l'origine.
  * Sur PC, sans ralentissement, l'écart disparaît : 5,2 s contre 5,6 s.
  * Le profilage montre environ 50 % de calcul en plus pour préparer chaque chapitre. Ce calcul vient du nettoyage de sécurité (DOMPurify 3), du cœur et des ajouts.
  * C'est la prochaine amélioration prévue.

---

## 5. Installation & déploiement

### Prérequis serveur (optionnel pour la bibliothèque & l'import)
* **PHP 7.4+ / 8.x** avec les extensions `zip` (`ZipArchive`), `gd`, `dom` (`DOMDocument`) et `simplexml`. Ce sont des modules du serveur, pas des fichiers du projet : sur un hébergement mutualisé, on les coche dans le panneau « Configuration PHP » / « Extensions PHP ». Sans `zip`, l'import répond « ZipArchive unavailable ».
* **Droits d'écriture** du serveur web (à régler sur le serveur, par FTP ou SSH, car ils ne voyagent pas avec les fichiers) :
  * `bibi/covers/` : `755` (ou `775` si le serveur web n'est pas propriétaire des fichiers) ; cache des couvertures de la bibliothèque.
  * `bibi-bookshelf/` : `755` / `775` ; uniquement si l'import serveur est activé (sinon `755` en lecture suffit).
  * Ne jamais mettre `777`. En SSH : `chmod 775 bibi/covers bibi-bookshelf`.
* **Activation de l'import serveur (`sanitize-epub.php`)** : désactivé par défaut. Définir la variable d'environnement `BIBI_UPLOAD_TOKEN` ou copier `bibi/.bibi-secret.php.example` vers `bibi/.bibi-secret.php` (ignoré par git) avec un jeton aléatoire robuste.
* **Synchronisation Kobo native (`bibi/kobo.php`)** : désactivée par défaut. Définir `BIBI_KOBO_TOKEN` (ou `kobo_token` dans `bibi/.bibi-secret.php`), donner les droits d'écriture au serveur web sur `bibi/kobo-cache/` et `bibi/` (pour `bibi/kobo-shelf.json`), puis ajouter le livre depuis le menu contextuel (**Envoyer sur Kobo**).
  * **Apache** : `bibi/.htaccess` réécrit déjà `/bibi/kobo/<token>/...` vers `bibi/kobo.php`. Pour une URL racine `/kobo/<token>/...`, ajouter dans le `.htaccess` racine : `RewriteRule ^kobo/(.*)$ bibi/kobo.php?kobo_path=$1 [QSA,L]`.
  * **Nginx / Reverse proxy** : prévoir `large_client_header_buffers 4 16k;` (pour les en-têtes `x-kobo-synctoken`), transmettre `X-Forwarded-Proto $scheme`, et rediriger `location ^~ /kobo/ { access_log off; rewrite ^/kobo/(.*)$ /bibi/kobo.php?kobo_path=$1 last; }` (`access_log off;` évite d'écrire le jeton URL dans les logs).
  * **Sur la liseuse Kobo** : dans `.kobo/Kobo/Kobo eReader.conf` (`[OneStoreServices]`), remplacer `api_endpoint=...` par `api_endpoint=https://ton-domaine/bibi/kobo/<token>` (ou `/kobo/<token>`), ainsi que `image_host=https://ton-domaine`, `image_url_template=.../cover/{ImageId}/{width}/{height}/false/image.jpg` et `image_url_quality_template=.../cover/{ImageId}/{width}/{height}/{Quality}/{IsGreyscale}/image.jpg`, puis redémarrer la Kobo. Un guide rapide est aussi accessible directement dans la bibliothèque (bouton `K`).
  * **Options** : installer le binaire `kepubify` (`kepubify_bin` ou `/usr/local/bin/kepubify`) pour convertir automatiquement en `.kepub.epub` mis en cache dans `bibi/kobo-cache/`, et définir `kobo_store_proxy => true` si vous souhaitez relayer les autres appels vers `storeapi.kobo.com`.
* **X-Ray & Récap' anti-spoiler (`bibi/xray.php`, `bibi/xray-worker.php`)** : désactivé tant qu'aucun fournisseur IA n'est configuré (Ollama local/VPS via [docs/ollama-docker-compose.yml](docs/ollama-docker-compose.yml), ou clé API OpenAI / Gemini / Claude configurable directement dans le bouton `✦` *Paramètres IA* de la bibliothèque ou dans `.bibi-secret.php`). Les fiches et résumés sont stockés en JSON dans `bibi/xray-cache/` (accès HTTP bloqué) et filtrés strictement au chapitre courant.
* **Taille maximale d'un livre importé : 10 Mo.** Elle est vérifiée dans le navigateur, dans `sanitize-epub.php` (`BIBI_MAX_UPLOAD_BYTES`) et imposée à PHP par `bibi/.user.ini` (PHP-FPM/CGI) et `bibi/.htaccess` (Apache + mod_php). Pour la changer, modifier ces quatre endroits ensemble (`bibi-enhancements.js` : `MAX_UPLOAD_BYTES`).

### Compilation & vérification depuis les sources
```bash
npm install
npm run build
npm test
```
Les fichiers prêts à déployer sont générés dans `__dist/` (`__dist/bibi/` — incluant `bibi-common.php`, `bookshelf.php`, `sanitize-epub.php` et `manage-book.php` — et `__dist/bibi-bookshelf/`).

### Version statique, sans PHP (GitHub Pages)
```bash
npm run build:static                                        # vers __dist-static/
node build/build.mjs --static --out=../bibi-lecteur/site    # met à jour le site publié
```
C'est la version publiée sur [jul1n.github.io/bibi-lecteur](https://jul1n.github.io/bibi-lecteur/) : pas de bibliothèque ni d'import, on ouvre un fichier EPUB (ou bibiZine `.zip`) de son appareil, sans envoi. Les surlignages sont rangés par identifiant de livre. Avec `--out=`, seuls les fichiers produits par la construction sont remplacés ; les autres dossiers (`ancienne-version/`, `decouvrir/`…) restent.

**Ne pas déplacer `resources/scripts/bibi.js` ni `presets/default.js`** : Bibi range les marque-pages des lecteurs sous l'adresse de `presets/default.js`. Le code propre à cette version est dans `__src/bibi-static/`, `bibi-static.js`, `locales/static.json` et sous les conditions `__BIBI_STATIC__`, retirées de la version PHP à la construction.

---

## 6. Licence & crédits

* **Bibi** : © [Satoru Matsushima](https://string-letters.com) ([@satorumurmur](https://github.com/satorumurmur/bibi)) — Licence [MIT](LICENSE).
* **Atkinson Hyperlegible** : Braille Institute — Licence [SIL Open Font License 1.1](__src/bibi/resources/fonts/OFL-LICENSE.txt).
* Bibliothèques intégrées : `sML.js` 3 (MIT) avec la couche de compatibilité `sml-compat.js`, `DOMPurify` (Apache-2.0 / MPL-2.0), `bibi-zip-loader` réécrit (MIT), `Material Icons` sous-ensemble 29 icônes (Apache-2.0).
