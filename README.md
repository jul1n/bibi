# Bibi — Lecteur EPUB personnel (`jul1n/bibi`)

🇫🇷 **Français** | 🇬🇧 [English version](README.en.md)

Fork modernisé, sécurisé et allégé de [Bibi v1.2.0](https://github.com/satorumurmur/bibi) conçu pour un usage personnel auto-hébergé : bibliothèque PHP avec miniatures, PWA 100 % hors-ligne, thèmes de lecture, police accessible auto-hébergée, annotations exportables et import/nettoyage d'EPUB côté serveur, tout en conservant le streaming HTTP progressif (`on-the-fly`).

---

## 1. Évolutions par rapport à `satorumurmur/bibi`

* **Bibliothèque dynamique (`bibi/bookshelf.php`)** :
  * Indexation automatique des fichiers `.epub` (insensible à la casse) et des dossiers EPUB décompressés dans `bibi-bookshelf/`.
  * Extraction des métadonnées OPF (titre, auteur) et génération de miniatures JPEG (`240px`) mises en cache dans `bibi/covers/` avec purge automatique des fichiers orphelins.
  * Filtrage instantané par titre/auteur, tri A–Z / Récents, et bandeau « Reprendre » avec pourcentage de lecture.
* **Interface lecteur enrichie (`bibi/resources/scripts/bibi-enhancements.js` & `.css`)** :
  * **Thèmes** : Auto (système), Clair, Sépia et Sombre, appliqués à l'interface et aux chapitres EPUB.
  * **Confort de lecture** : vue calme sans distraction, affichage 1 ou 2 colonnes (sur grand écran), mode sélection de texte dédié.
  * **Police accessible auto-hébergée** : **Atkinson Hyperlegible** (`.woff2` latin + latin-ext, 400/700, normal/italique, licence SIL OFL) embarquée localement, sans aucun appel externe à Google Fonts.
  * **Recherche dans le livre** : surlignage des occurrences et navigation précédent/suivant avec bascule automatique de page en mode paginé (`Bibi.focusOn`).
  * **Surlignages & notes** : 4 couleurs, notes associées, panneau latéral dédié, export **Markdown (`.md`)** et **JSON (`.json`)**.
  * **Interface multilingue (12 langues)** centralisée dans `__src/bibi/resources/locales/translations.json` (FR, EN, ZH, ES, HI, AR avec RTL, PT, RU, JA, DE, KO, IT) avec détection automatique, sélecteur intégré et traduction des menus natifs Bibi.
* **PWA 100 % hors-ligne (`bibi/sw.js` & `bibi/manifest.webmanifest`)** :
  * Installation sur mobile/desktop (icônes 192px et 512px, guide iOS intégré).
  * Service Worker (`bibi-reader-v15`) précâchant le shell, les extensions (`sanitizer.js`, `on-the-fly.js`, `at-once.js`, worker) et les polices, et mettant en cache les livres et couvertures consultés.
* **Import & nettoyage d'EPUB côté serveur (`bibi/sanitize-epub.php`)** :
  * Reconditionnement conforme à la spécification EPUB (`mimetype` non compressé en première entrée), suppression des fichiers non référencés par le manifeste OPF, nettoyage DOM des contenus HTML/XHTML/SVG/CSS et réencodage GD des images.

---

## 2. Corrections de sécurité, bugs et accessibilité réalisées

### Sécurité
* **Authentification & CSRF sur `sanitize-epub.php`** : upload serveur **désactivé par défaut** tant qu'aucun jeton (`BIBI_UPLOAD_TOKEN` ou `.bibi-secret.php`) n'est configuré ; validation par jeton serveur + jeton CSRF en session PHP (`hash_equals`).
* **Protection anti Zip-Bomb & Image-Bomb** : plafonds stricts (50 Mo upload, 5 000 entrées max, 20 Mo/entrée, 150 Mo décompressés), lecture streamée bornée (`getStream()`) bloquant aussi les en-têtes ZIP falsifiés, et contrôle des dimensions via `getimagesizefromstring()` (max 8000×8000 / 40 MP) avant décodage GD.
* **Sanitization DOM stricte** : remplacement des regex HTML/SVG par un parseur `DOMDocument` (suppression des scripts, iframes, objets, gestionnaires `on*`, URI `javascript:`/`vbscript:`/`data:`, `@import`, `expression()`, URL externes dans `<style>` et `<use>`).
* **Correction des XSS du cœur Bibi (`bibi.heart.js` & `extensions/sanitizer.js`)** : échappement HTML des métadonnées OPF dans `h1` et les couvertures, sanitization DOMPurify des documents de navigation (`nav.xhtml` / `toc.ncx`), mise à jour vers **DOMPurify 3.5.1** (**0 vulnérabilité** sur `npm audit --omit=dev`), blocage de `<meta http-equiv>` et des `<link>` externes.
* **Durcissement serveur & HTTP** : suppression du fallback d'écriture brute dans `bookshelf.php`, protection contre les liens symboliques (`realpath`), écritures atomiques, liste blanche Apache stricte dans `covers/.htaccess` (`^[a-f0-9]{32}\.jpg$`), désactivation PHP dans `covers/` et `bibi-bookshelf/`, CSP durcie sans `'unsafe-inline'`/`'unsafe-eval'` dans `script-src`, ajout de `frame-ancestors 'self'` et HSTS.

### Accessibilité (WCAG / RGAA)
* Attribut `lang` dynamique sur `<html>` et suppression de `maximum-scale=1.0` dans `<meta name="viewport">` pour autoriser le zoom mobile.
* Remplacement des `<label tabindex="0">` et `<div>` cliquables par de vrais `<button>` accessibles au clavier.
* Remplacement de `window.prompt()` / `window.alert()` par une modale accessible (`role="dialog"`, `aria-modal="true"`, piège de focus `Tab`/`Shift+Tab`, fermeture `Échap`, retour du focus).
* Ajout des `aria-label`, `aria-live="polite"`, `:focus-visible` global, `@media (prefers-reduced-motion: reduce)` et amélioration des contrastes en mode calme.

### Corrections de bugs & cohérence
* **Build Webpack / Gulp corrigé** : copie complète de tous les fichiers du fork (`.htaccess`, PHP, SW, manifeste, polices, icônes) avec préservation de l'arborescence, suppression du doublon d'entrée `bibi.js` et compatibilité Windows (`cross-env`).
* **Service Worker corrigé** : mise en cache effective des réponses réseau (`bookshelf.php`, `covers/`, `.epub`), précâchage résilient (`Promise.allSettled`) et gestion des navigations `?book=...` ; masquage automatique du bouton d'import serveur hors-ligne.
* **Surlignages & lecture** : surlignages scopés par chapitre avec identifiants uniques, non-chevauchement entre les panneaux Recherche et Notes, préservation des caractères RTL/ZWJ et de la transparence PNG dans `sanitize-epub.php`, délégation de la restauration de position au mécanisme natif Bibi (sans conflit de scroll).
* **Cohérence i18n** : harmonisation FR/EN (`← Bibliothèque`, unités `Mo/Ko/o` vs `MB/KB/B`, noms de couleurs traduits, `getPref`/`setPref` unifié).

---

## 3. Allégement mesuré (vs `satorumurmur/bibi` d'origine)

Suppression du poids mort hérité d'Internet Explorer 11 (worker alternatif `.alt.js` de 796 Ko, anciens formats `.ttf`/`.woff`/`.eot` de Material Icons, 11 polyfills IE11, extensions obsolètes `zine.js`, `analytics.js` et `unaccessibilizer.js`, `presets/README.md` en prod), ciblage des navigateurs modernes (`not IE 11`, Terser `ecma: 2018`) et minification Webpack/Terser/cssnano de `bibi-enhancements.*` :

| Mesure | `satorumurmur/bibi` (origine) | `jul1n/bibi` (avant allégement) | `jul1n/bibi` (actuel) | Écart final |
| --- | ---: | ---: | ---: | ---: |
| **Sources `__src/bibi`** *(hors samples)* | 1 898 Ko (77 fichiers) | 2 113 Ko (96 fichiers) | **1 309 Ko** (89 fichiers) | **-31 % vs origine** |
| **Distribution `__dist/bibi` complète** | ~2 310 Ko brut | 2 492 Ko brut / 1 019 Ko gzip | **1 231 Ko brut / 516 Ko gzip** | **-1 261 Ko (-50,6 %)** |
| **`bibi.js` compilé** | ~215 Ko brut | 216,4 Ko brut / 60,3 Ko gzip | **197,5 Ko brut / 57,2 Ko gzip** | **-18,9 Ko** |
| **`bibi-enhancements.js` + `.css`** | — | 77,2 Ko brut / 18,5 Ko gzip | **52,5 Ko brut / 15,2 Ko gzip** | **-32 % brut** |
| **1er chargement réseau (avec `on-the-fly`)** | ~406 Ko brut / **~103 Ko gzip** | ~487 Ko brut / ~123 Ko gzip | **430 Ko brut / 113 Ko gzip** | **+10 Ko gzip** *(pour toute la surcouche + PWA)* |
| **Dépendances runtime (`package.json`)** | 17 paquets | 17 paquets | **6 paquets** | **-11 dépendances** *(0 vulnérabilité)* |

---

## 4. Gains de vitesse d'exécution & performances

* **Chargement initial (cold start)** : le ciblage ES2018 réduit `bibi.js` de ~19 Ko et supprime les helpers Babel ES5 ainsi que le chargement conditionnel des polyfills ; le surcoût de `bibi-enhancements.js` minifié (12 Ko gzip, vanilla JS sans framework) est inférieur à **2–5 ms** de parse/eval.
* **Chargements suivants (warm start)** : nettement **plus rapide que le Bibi d'origine** grâce au Service Worker qui sert le shell, les extensions, les polices et les ouvrages déjà ouverts directement depuis le cache local (quasi 0 ms réseau, fonctionnement hors-ligne complet).
* **Fluidité en lecture** :
  * `MutationObserver` scopé uniquement à `#bibi-main` avec inspection directe des `addedNodes` (évite tout `querySelectorAll('iframe')` global lors des mouvements du slider ou du menu).
  * Réapplication des surlignages optimisée en **un seul parcours `TreeWalker` par chapitre** ($O(N_{\text{nœuds}} + N_{\text{notes}})$ en ordre inverse) au lieu d'un parcours complet par note.
  * Streaming HTTP progressif (`on-the-fly.js` + `worker.js`) conservé pour ouvrir rapidement les EPUB volumineux.

---

## 5. Installation & déploiement

### Prérequis serveur (optionnel pour la bibliothèque & l'import)
* **PHP 7.4+ / 8.x** avec les extensions `zip` (`ZipArchive`), `gd`, `dom` (`DOMDocument`) et `simplexml`. Ce sont des modules du serveur, pas des fichiers du projet : sur un hébergement mutualisé, on les coche dans le panneau « Configuration PHP » / « Extensions PHP ». Sans `zip`, l'import répond « ZipArchive unavailable ».
* **Droits d'écriture** du serveur web (à régler sur le serveur, par FTP ou SSH, car ils ne voyagent pas avec les fichiers) :
  * `bibi/covers/` : `755` (ou `775` si le serveur web n'est pas propriétaire des fichiers) ; cache des couvertures de la bibliothèque.
  * `bibi-bookshelf/` : `755` / `775` ; uniquement si l'import serveur est activé (sinon `755` en lecture suffit).
  * Ne jamais mettre `777`. En SSH : `chmod 775 bibi/covers bibi-bookshelf`.
* **Activation de l'import serveur (`sanitize-epub.php`)** : désactivé par défaut. Définir la variable d'environnement `BIBI_UPLOAD_TOKEN` ou copier `bibi/.bibi-secret.php.example` vers `bibi/.bibi-secret.php` (ignoré par git) avec un jeton aléatoire robuste.
* **Taille maximale d'un livre importé : 10 Mo.** Elle est vérifiée dans le navigateur, dans `sanitize-epub.php` (`BIBI_MAX_UPLOAD_BYTES`) et imposée à PHP par `bibi/.user.ini` (PHP-FPM/CGI) et `bibi/.htaccess` (Apache + mod_php). Pour la changer, modifier ces quatre endroits ensemble (`bibi-enhancements.js` : `MAX_UPLOAD_BYTES`).

### Compilation depuis les sources
```bash
npm install
npm run build
```
Les fichiers prêts à déployer sont générés dans `__dist/` (`__dist/bibi/` et `__dist/bibi-bookshelf/`).

---

## 6. Licence & crédits

* **Bibi** : © [Satoru Matsushima](https://string-letters.com) ([@satorumurmur](https://github.com/satorumurmur/bibi)) — Licence [MIT](LICENSE).
* **Atkinson Hyperlegible** : Braille Institute — Licence [SIL Open Font License 1.1](__src/bibi/resources/fonts/OFL-LICENSE.txt).
* Bibliothèques intégrées : `sML.js` 3 (MIT) avec la couche de compatibilité `sml-compat.js`, `DOMPurify` (Apache-2.0 / MPL-2.0), `JSZip` (MIT / GPLv3), `bibi-zip-loader` réécrit (MIT), `Material Icons` (Apache-2.0).
