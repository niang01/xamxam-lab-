# XAM-XAM LAB — état du projet (point de reprise)

Mis à jour à chaque étape. **Reprendre à partir de ce fichier, sans recommencer le projet.**
Dépôt : `niang01/xamxam-lab-` (branche `main`). Indépendant de SUUF (aucun fichier, service, base ni secret partagé).
En ligne : https://xamxam-lab.onrender.com (Render, plan free, déploiement automatique depuis `main` ; base Neon `xamxam-db`).

## Vérifié (exécuté, preuves dans docs/RAPPORT_DE_TESTS.md)
| Contrôle | Résultat |
|---|---|
| Typage strict, lint | ✅ 0 erreur |
| Tests unitaires + intégration | ✅ 460/460 (69 fichiers, 01/12) |
| Parcours de bout en bout (Playwright) | ✅ 26/26 en local (27/11) ; avant : 20/20 (ordinateur + Pixel 7) ; en production le 26/11 : laboratoire IoT, dimensionnement, téléphone, espaces, interface, marketplace, mots de passe, rubriques |
| Production : inscription, profil, connexion, déconnexion, session, tableau de bord | ✅ téléphone, tablette, ordinateur (23/11) |
| APK Android (debug, relié à l'adresse publique) | ✅ compilé ; ❌ non essayé sur un vrai téléphone |

## 01/12 — demande « comparaison avec les schémas du cours, photos dans toutes les rubriques »
- FAIT : schémas développés (src/lib/schematics/developpe.ts + industriels.ts), générateurs reliés (planche + scénarios), monte-charge,
  planche dans TP et éditeur (SheetView) ; photos marketplace (MediaManager sur l'annonce) ; photos proposées sur la bibliothèque
  (migration 0029, src/server/component-photos.ts, modération admin) ; comptes de test masqués + purge admin.
- 02/12 FAIT : récolte des photos d'équipements terminée et validée (43 photos publiées, refus motivés) ; planches unifilaires (tableau, PV autonome, PV réseau) et pneumatique ISO 1219 (src/lib/schematics/planches.ts).
- 02/12 production : schémas, planches et photos rejoués avec succès (ordinateur + Pixel 7).
- 02/12 FAIT ET VALIDÉ EN PRODUCTION : NDVI Sentinel-2 (Earth Search + AWS, sans compte), imagerie NASA GIBS (11 couches),
  routage automatique PCB + plans de masse, écran OLED SSD1306 (bibliothèques Adafruit d'origine). 481 tests, e2e 64/64.
- SITL ArduPilot : téléchargement/exécution du binaire refusé par le contrôle d'autorisations → autorisation attendue.
- RESTE : purge des comptes de test en production (action de l'administrateur).

## ORDRE GÉNÉRAL DE FINALISATION (30/11) — PLAN DE TRAVAIL ET POINT DE REPRISE
Consigne : finaliser réellement toutes les exigences (cahier des charges initial + tous les prompts), lot par lot,
tester, commiter, déployer ; statuts ABSENT / EN COURS / INCOMPLET / À TESTER / FONCTIONNEL / VALIDÉ dans le bilan final.
Ne jamais inventer données, normes, résultats ; jamais SUUF ; aucune dépense sans accord.
Lots (ordre imposé) et état :
- Lot 1 — bloquants, base, comptes, navigation, déploiement : FAIT (CI verte 55ec360, navigation stabilisée) ; production à revérifier au lot 11
  * CI en échec depuis 35377c3 : data/catalogue ignoré par .gitignore (règle « data ») → corrigé (/data/* + !/data/catalogue/),
    copié dans l'image (Dockerfile) ; workflow sauvegarde.yml invalide (YAML) → corrigé.
  * REA : connecteur claude.ai non ajouté au compte (rien dans le dépôt à corriger) ; Neon (plugin) : hôte mcp.neon.tech bloqué par le proxy.
- Lot 2 — éditeur électrique + Electronics Lab pro : FAIT (SchematicEditor pro, netlist Q/QP/M/MP/Z/OA/AM/LBL, instruments,
  4 plans types ; tests e2e electronique.spec.ts). Reste : PCB et circuits intégrés complexes → lot 6.
- Lot 3 — atelier IoT : FAIT (sim-boards.ts, avr-sim.ts AvrSim + périphériques, firmware.ts compileFor + bibliothèques + DWARF,
  arduino-libs/ Servo DHT LiquidCrystal_I2C, debug.ts, stk500.ts, 6 cartes au catalogue, e2e iot-cartes.spec.ts).
  Reste : OLED (pas de police libre intégrée), simulation ESP32/RP2040/STM32 (aucun émulateur libre), STK500v2 (Mega), essais sur carte réelle.
- Lot 4 — 617 références (605 KiCad + 12 équipements ajoutés le 01/12 : Raspberry Pi 5, 3 B+, Zero 2 W, Pico 2, Arduino Mega 2560 et Due,
  BeagleBone Black, NodeMCU DevKit 0.9, ABB SH201-B6 et ESB20-20, HP 34401A, Keithley 2100 — fiches officielles vérifiées) : EN COURS. Photos : 42 références contrôlées une par une sur planches (30/11–01/12) → 40 photos publiées (28 composants, 12 équipements)
  (marquage lu ou titre exact + boîtier), 14 refusées avec motif (data/catalogue/photos-validation.json ; scripts/catalogue/approve.py).
  Récolte des candidats en cours (Wikimedia limite fortement le débit : 429). Reste : autres références, équipements hors KiCad, bilan par filière.
- Lot 5 — logiciels de dimensionnement : FAIT pour l'ombrage 3D (shading.ts + ShadingStudy.tsx, e2e ombrage.spec.ts) ;
  pompage, séchage, biomasse, compostage, solaire thermique : déjà complets (lots H et I), revus le 30/11.
- Lot 6 — PCB : FAIT (src/lib/pcb/board.ts + fab.ts, PcbEditor.tsx, /lab/electronics/pcb, /api/pcb ; Gerber X2, Excellon,
  .kicad_pcb relus par gerbonara et kiutils dans tests/integration/pcb.test.ts ; e2e pcb.spec.ts). Pas de routeur automatique.
- Lot 6 — BIM : FAIT (src/lib/bim/building.ts, BuildingEditor.tsx, /lab/batiment, /api/batiments ; niveaux, murs, portes,
  fenêtres, escaliers (Blondel), dalles, toiture terrasse / deux versants, cotations, 3D, métré ; IFC4 validé par ifcopenshell
  (schéma + règles EXPRESS, volumes recalculés = métré) et DXF par ezdxf dans tests/integration/bim.test.ts ; e2e batiment.spec.ts).
  Outils de relecture installés en CI (scripts/validation/requirements.txt).
- Lot 6 — espaces par filière : FAIT (/espaces, src/lib/workspaces.ts : 20 filières → éditeurs, laboratoires, logiciels de
  dimensionnement, bibliothèque filtrée ; liens vérifiés par test ; « Développement web et mobile » : outil spécialisé non disponible, affiché).
  STEP et DWG non proposés (aucune implémentation libre vérifiable ici).
- Lot 7 — banques de projets A à Z : FAIT (dossier en 35 rubriques déjà complet ; plan 2D et modèle 3D renvoient désormais aux éditeurs
  spécialisés de la filière : circuit imprimé, bâtiment BIM ; test banque).
- Lot 8 — Aláji par discipline : outils pcb_check (agent électronique), building_quantities (agent génie civil), shading_analysis
  (agent solaire), moteurs testés, documents d'autrui refusés (test alaji). Marème : déjà en boutique (lot K–M).
- Lot 9 — boutique : FAIT pour les rôles et l'approvisionnement (migration 0024 ; src/lib/shop-team.ts, src/server/shop-team.ts ;
  /api/shop/team|suppliers|stock|supplier-prices ; onglets Stock, Fournisseurs, Équipe dans /boutique/gestion ; /boutique/equipe ;
  tests boutique-equipe (intégration 5, e2e)). Rôles : administrateur (plateforme), vendeur (propriétaire), gérant, préparateur,
  gestionnaire de stock, client. Prix d'achat et fournisseurs saisis par l'équipe, datés, source obligatoire ; marge seulement si
  les deux prix existent. PAIEMENT : toujours en attente de la décision de l'exploitant (aucun encaissement, rien de simulé).
- Lot 10 — fonctions générales : EN COURS. Passkeys FAIT (migration 0025, src/server/passkeys.ts, PasskeysCard, connexion ;
  tests passkeys intégration + e2e). GIBS : hôte bloqué par le proxy de l'environnement de travail (non testable ici).
  Modbus RTU + MAVLink FAIT (codecs vérifiés octet par octet par pymodbus/pymavlink ; UI Web Serial ; e2e en émulation).
  À suivre : bilan des fonctions impossibles ici (GIBS/SMAP/NDVI, push, CRDT, BLE, LoRa, SITL, paiement, abonnements).
- Lot 11 — FAIT : 443 tests automatisés, e2e complets en local, 20/20 parcours en production (30/11), bilan final par exigence :
  docs/BILAN_FINAL.md (statuts VALIDÉ / FONCTIONNEL / À TESTER / INCOMPLET / EN COURS / ABSENT et décisions attendues).
  Reprise : poursuivre la validation des photos (récolte : scripts/catalogue/candidates.py puis approve.py) ; GIBS si l'hôte est autorisé.

## EN COURS (30/11) — Exigences complémentaires (boutique type Shopify, éditeurs pro, IoT) — POINT DE REPRISE
Fait (commité) — Lot Q-1 gestion des produits : migration 0022 ; src/lib/shop-product.ts (règles pures) ; src/server/shop-products.ts ;
API /api/shop/products, /products/[id], /products/[id]/media, /images/[id] (PUT remplacement, DELETE), /files/[id] (vidéo, PDF) ;
pages /boutique/produits, /boutique/produits/[id|nouveau], /boutique/produit/[id] ; composants src/components/shop/* (caméra,
recadrage, galerie) ; e2e boutique-produits.spec.ts (ordinateur + téléphone) ✅.
Reste, dans l'ordre :
- Q-2 commerce ✅ (migration 0023, /boutique/gestion, /api/shop/discounts|collections|dashboard, e2e boutique-commerce.spec.ts).
  Reste éventuel : équipes par boutique (rôles gérant/préparateur).
- Q-3 éditeur professionnel ✅ pour /schemas (DiagramEditor : src/lib/editor-ops.ts, fils à angles `via`, e2e editeur.spec.ts).
  Suite possible : appliquer le même espace de travail à l'Electronics Lab (SchematicEditor, ngspice) et à l'atelier IoT.
- Q-4 atelier IoT ✅ (src/lib/iot/workbench.ts, src/components/iot/Workbench.tsx, /api/iot/benches, e2e iot-atelier.spec.ts).
  Suites possibles : autres composants (servo : minuterie 1 non émulée ; afficheurs I2C), simulation ESP32/Pico (aucun émulateur libre intégré).
- Électronique (SchematicEditor, ngspice) : reprendre l'espace de travail professionnel de /schemas.
- Lot P (ci-dessous) : photos validées, fiches hors KiCad, bilan par filière.

## EN COURS (27/11) — Lot P : catalogue de références réelles — POINT DE REPRISE
Fait (commité) :
- 605 références réelles (bibliothèques KiCad CC BY-SA 4.0 : modèle, fabricant déduit du domaine officiel de la fiche, fiche technique,
  brochage, empreinte, variantes) dans data/catalogue/references.json, chargées en base (migration 0021, statut « catalogue », clé stable,
  rien supprimé) ; 289 modèles 3D de boîtiers (public/catalogue/3d) ; brochages interactifs (ESP32 uPesy, Arduino UNO R3, Pico).
- Bibliothèque : filtres fabricant / type / « avec photo », fiche détaillée (ComponentSheet), comparaison ; boutique : références réelles ;
  Marème propose les références réelles ; tests unitaires et d'intégration du catalogue.
Reste à faire :
1. Photos : réseau Wikimedia autorisé (commons, upload, thumb.wikimedia.org). Originaux limités (429, Retry-After 600) → miniatures
   via Special:FilePath?width=640 (fonctionne). Collecte : scripts/catalogue/candidates.py (catégories propres au modèle uniquement)
   → planches de contrôle → VALIDATION VISUELLE OBLIGATOIRE (photo = modèle exact) → data/catalogue/photos.json → build.py.
   Données de collecte : data/catalogue/collecte/ (probe-out.json : 33 modèles KiCad ont une catégorie Commons ; explore3.json :
   catégories par marque/modèle, ~1 900 photos libres dont la sélection par titre de modèle est à faire).
2. Fiches hors KiCad (disjoncteurs, contacteurs, compteurs, compresseurs, SSD, oxymètres, multimètres, cartes) dans
   data/catalogue/extra.json à partir des photos dont le titre identifie le modèle ; fiche technique = null si non vérifiable.
3. e2e (bibliothèque, fiche, boutique), docs (CONFORMITE, RAPPORT_DE_TESTS, ETAT_REALISATION), bilan par filière, production.
Reconstruire : python3 scripts/catalogue/build.py data/catalogue/collecte/kicad_refs.json data/catalogue/photos.json data/catalogue/collecte/models3d.json

## Réalisé le 27/11 (rectification)
- Retour sur toutes les pages ; reconnexion automatique corrigée (tentatives, session glissante).
- 69 symboles normalisés ; laboratoire Automatisme (Ladder, Grafcet, Modbus, /api/plc).
- 12 cours intégrés (migration 0020), 21 TP (/travaux-pratiques), schémas types, simulations ; boutique illustrée.

## Réalisé le 26/11 (exécution intégrale)
- 27 logiciels de dimensionnement ; Aláji : 25 agents, outils `list_software` et `run_study`.
- Laboratoire IoT : compilation Arduino réelle sur le serveur (avr-gcc, cœur Arduino : image Docker et CI), simulation avr8js, .hex.
- Plans cotés et en calques (PDF, DXF) ; lecture technique des documents ; maquette 3D depuis une étude.
- Boutique : 31 rayons, tri, import CSV, retours. Banque : dossier de 35 rubriques, progression.
- Tableau final : docs/CONFORMITE_CAHIER_DES_CHARGES.md (interventions restantes en fin de document).

## Réalisé le 23/11 (audit complet demandé par l'exploitant)
1. **Comptes** : clés serveur générées et conservées en base si absentes ; administrateur principal (XX_ADMIN_EMAILS, secours : code des journaux → /installation) ; configuration du profil (/bienvenue) ; mot de passe oublié / réinitialisation (/mot-de-passe-oublie, /reinitialisation) ; vérification d'adresse ; verrouillage après 5 échecs ; messages en français.
2. **Licences** : essai 90 jours, catégories, clés hachées, postes, attribution, renouvellement, révocation, historique, intégrité HMAC, contrôle serveur (HTTP 402) ; administration par onglets ; page /licence. Paiement : non intégré (architecture prête : `issueLicences`).
3. **Aláji IA** : renommage, fournisseur configurable (Anthropic / compatible OpenAI), analyse des demandes, agent vérificateur réel, rapports et suivi de projets, historique.
4. **Espaces** : Schémas 2D multidisciplines (/schemas) ; Studio : scénarios 4D (énergie, réservoir, chambre froide, bilans de conservation), maquette 3D paramétrique (masse, CdG, STL).
5. **Bibliothèque** : 127 composants génériques, 12 disciplines, paramètres avec unités.
6. **Projets** : 10 modèles × 6 niveaux, dossier complet, composants et budget, rapport et présentation (.md).
7. **Guides intégrés** (/guide) : première connexion, tableau de bord, Aláji IA, 2D, 3D/4D, bibliothèques, projets IoT, disciplines, licence, administrateur.
Audit détaillé : docs/AUDIT_DISCIPLINES.md.

## Réalisé le 24/11 — profil et mots de passe
- Profil professionnel : nom complet, fonction, spécialité, organisation, pays, « Présentation de moi » (dès l'inscription), présentation professionnelle ; carte « Mon profil » (affichage + modification) dans Paramètres ; migration 0010.
- Œil d'affichage sur tous les champs de mot de passe (inscription, confirmation, connexion, changement, réinitialisation, double authentification) : affichage temporaire (re-masqué au 2e appui, après 30 s, à l'envoi du formulaire ou en quittant la page) ; indicateur de robustesse et de concordance. Mots de passe jamais en clair (scrypt), absents des réponses, journaux et base — test automatique.

## Réalisé le 25/11 — audit exhaustif (tableau : docs/TABLEAU_DE_CONTROLE.md)
- Documents traités par Aláji IA (/documents) : extraction (PDF, Word, Excel, PowerPoint, OCR, DXF, STL), exercices résolus et corrigés, exports PDF, Word, Excel et Markdown.
- 9 générateurs de schémas (éditeur 2D et Aláji IA).
- Bibliothèque : 190 composants, 23 disciplines, 20 filières.
- Banque de 190 projets, dont 100 IoT, avec 11 programmes compilés.
- 19 modèles d'exercices et épreuves.
- Boutique : 15 rayons, panier, commandes, stock, vendeurs, administration ; paiement hors plateforme.
- FAD : ressources, devoirs, notes, progression.
- Licences : appareils autorisés (migration 0016), suspension et réactivation protégées par l'étiquette d'intégrité.
- 6 guides ajoutés.
- Incident de production du 25/11 (≈06:33–06:49 UTC) corrigé dans le commit 27a28f1.

## Cahier des charges général (25/11, en cours — par lots)
- Fait : 7 logiciels de dimensionnement (électricité, PV, pompage, solaire thermique, séchage, biogaz, compostage) ; bibliothèque 397 composants sans doublon ; banque 305 projets dont 215 IoT dans 35 secteurs ; Marème IA ; Aláji avec contexte d'étude et historique supprimable ; planches PDF A4–A1 avec cartouche et DXF ; sauvegarde complète. Conformité : docs/CONFORMITE_CAHIER_DES_CHARGES.md.
- À suivre : logiciels des autres disciplines (génie civil, télécoms, robotique, automatisme…) ; éditeur de code et simulation embarquée IoT ; plans d'installation cotés ; lecture de plans/photos ; agents spécialisés supplémentaires ; rayons de boutique manquants.

## Action de l'exploitant
- Se connecter avec l'adresse déclarée dans `XX_ADMIN_EMAILS` (Render) : le compte devient administrateur principal.
- Facultatif : fournisseur de courriel (XX_MAIL_*) et d'IA (AI_PROVIDER…) — voir docs/GUIDE_INSTALLATION.md.
- Proposer la révocation de la clé d'API Render après le déploiement (lecture seule utilisée).

## Non disponible / non validé (affiché comme tel)
CAO volumique, éléments finis, dynamique des solides, émulation réseau, calcul réglementaire de structures, paiement en ligne, livraison par transporteur, circuits imprimés, extraction d'images des documents, IA générative sans fournisseur configuré, drones : armement / décollage non validés sur SITL (aucun drone réel pilotable), Sentinel-2 / NDVI (lecture des bandes vérifiée, non intégrée).

## Prochaine tâche exacte
1. Vérifier en production les appareils et la suspension après déploiement.
2. Lots suivants : étendre la banque de projets (190, objectif : plusieurs centaines) et les modèles d'exercices, puis ajouter des cours FAD rédigés ou fournis par des formateurs.
3. Sentinel-2 (recherche STAC et NDVI) ; validation des drones sur simulateur SITL.
