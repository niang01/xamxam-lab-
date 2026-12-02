# Bilan final par exigence — ordre général de finalisation (30/11/2026)

Statuts : **VALIDÉ** (tests automatisés réussis **et** parcours rejoué en production sur https://xamxam-lab.onrender.com) ·
**FONCTIONNEL** (tests automatisés ou en émulation réussis ; pas d'essai en production ou sur matériel) · **À TESTER**
(réalisé, essai impossible ici : matériel, compte ou service attendu) · **INCOMPLET** (partie réalisée, reste nommé) ·
**EN COURS** · **ABSENT**.

Types d'essais : *auto* = tests unitaires et d'intégration (Vitest, base PGlite neuve) ; *e2e* = parcours navigateur
(Playwright, ordinateur et Pixel 7) ; *émulation* = moteur ou périphérique simulé (ngspice, avr8js, port série factice) ;
*réf.* = relecture par un outil libre indépendant ; *prod.* = parcours rejoué en production ; *physique* = sur matériel réel.
Aucun essai physique n'a été réalisé (aucun matériel raccordé).

État des tests au moment du bilan : **481 tests automatisés réussis** (72 fichiers, 02/12) ; e2e locaux 64/64 ; parcours e2e locaux tous réussis ;
CI GitHub : verte au commit `733bb65`, échecs intermittents corrigés depuis (attentes explicites) — voir RAPPORT_DE_TESTS.md.

## Lot 1 — Bloquants, base, comptes, navigation, déploiement
| Exigence | Statut | Preuve |
|---|---|---|
| CI réparée (catalogue ignoré par git, workflow de sauvegarde invalide) | VALIDÉ | CI verte `55ec360`, `733bb65` ; catalogue présent en production |
| Base Neon, comptes, sessions, reconnexion, navigation | VALIDÉ | auto + e2e + prod. (santé : base postgres, secrets configurés, administrateur existant) |

## Lot 2 — Éditeur électrique et Electronics Lab
| Exigence | Statut | Preuve |
|---|---|---|
| Espace de travail professionnel (historique, copier-coller, zoom, plein écran, ERC) | VALIDÉ | e2e electronique + prod. 30/11 |
| Instruments (multimètre, oscilloscope, Bode, balayage DC) sur ngspice réel | VALIDÉ | auto (4 simulations ngspice) + e2e + prod. |
| Transistors, MOSFET, Zener, ampli-op, étiquettes de nets ; plans types | VALIDÉ | auto + e2e + prod. |

## Lot 3 — IoT
| Exigence | Statut | Preuve |
|---|---|---|
| Compilation avr-gcc réelle, simulation Uno, Nano, Mega 2560 | VALIDÉ | auto (17) + e2e + prod. (compilation sur le serveur Render) |
| Périphériques simulés (servo, HC-SR04, DHT22, LCD I2C, pas à pas, moteur CC, PIR) | VALIDÉ | auto + e2e + prod. |
| Débogueur pas à pas (lignes DWARF), points d'arrêt | VALIDÉ | auto + e2e + prod. |
| Téléversement sur carte réelle (STK500 par Web Serial) | À TESTER | protocole testé (auto, 4) ; aucune carte raccordée |
| Écran OLED SSD1306 (I2C) | VALIDÉ | prod. 02/12 (compilation sur le serveur Render, ordinateur et Pixel 7) ; 02/12 : contrôleur simulé d'après la fiche SSD1306 ; bibliothèques Adafruit GFX/SSD1306/BusIO d'origine (BSD/MIT, provenance et licences conservées) compilées par avr-gcc ; pixels vérifiés un à un (auto) ; exemple LM35 + OLED (e2e ordinateur et Pixel 7) |
| Simulation ESP32, RP2040, STM32 | ABSENT | aucun émulateur libre intégré ; brochages réels affichés |
| Projets IoT de tous secteurs | VALIDÉ | 36 secteurs, 220 projets (auto banque) |

## Lot 4 — Les 605 références
| Exigence | Statut | Preuve |
|---|---|---|
| Photos validées une par une | INCOMPLET | Récolte terminée (02/12) : 42 composants et 37 catégories d'équipements contrôlés sur planches ; **43 photos publiées** (marquage lu ou titre exact, ex. CH340C/E/G), refus motivés consignés pour chaque catégorie (`data/catalogue/photos-validation.json`, test). Les autres références restent sans photo libre vérifiable ; les membres peuvent en proposer (modération). Photos de fabricants non reprises (droit d'auteur) |
| Fiches techniques | FONCTIONNEL | 605/605 avec lien fourni par KiCad (disponibilité des liens non vérifiée) |
| Références hors KiCad (équipements) | INCOMPLET | 12 équipements ajoutés le 01/12 (cartes Raspberry Pi, Arduino, BeagleBone, NodeMCU ; disjoncteur et contacteur ABB ; multimètres HP et Keithley) : fiches officielles vérifiées, photos validées ; récolte des catégories terminée le 02/12 |
| Photos proposées par les membres (bibliothèque) et photos d'annonces (marketplace), fichier ou caméra | VALIDÉ | auto (4) + e2e ordinateur et Pixel 7 (caméra simulée) + prod. 02/12 (proposition, retrait, photo d'annonce, sans débordement sur téléphone) ; publication après modération (modération validée en local) |
| Bilan par filière | FONCTIONNEL | `docs/CATALOGUE_BILAN.md` (généré) : 6 filières sans référence (mécanique, génie civil, froid, plomberie, santé, développement web) |

## Lot 5 — Logiciels de dimensionnement
| Exigence | Statut | Preuve |
|---|---|---|
| PV : géocodage mondial, ombrage 3D réel (soleil heure par heure, obstacles, masque d'horizon) | VALIDÉ | auto (5) + e2e ombrage + prod. |
| Pompage, séchage, biomasse, compost, solaire thermique | VALIDÉ | lots H et I (auto + e2e + prod. antérieurs) |

## Lot 6 — Éditeurs spécialisés, CAO, BIM, PCB, exports
| Exigence | Statut | Preuve |
|---|---|---|
| PCB : carte depuis le schéma, placement, routage double face, vias, chevelu, DRC | VALIDÉ | auto + e2e + prod. |
| Gerber X2, perçage Excellon, .kicad_pcb, nomenclature | VALIDÉ | réf. gerbonara et kiutils (auto) ; téléchargements e2e + prod. |
| Routeur automatique, plans de masse | VALIDÉ | prod. 02/12 (ordinateur et Pixel 7) ; 02/12 : routeur Lee/A* deux faces avec vias (sans arrachage-reroutage : échec signalé) ; plans de masse (isolement par construction, îlots supprimés, régions Gerber) ; auto (6 : DRC sans erreur après routage, contrôle indépendant de l'isolement de chaque rectangle) + réf. gerbonara (nombre et surface des régions) et kiutils (zone) + e2e ordinateur et Pixel 7 |
| BIM : niveaux, murs, portes, fenêtres, escaliers, dalles, toiture, cotes, 3D, métré | VALIDÉ | auto + e2e + prod. |
| Export IFC4 | VALIDÉ | réf. ifcopenshell : schéma et règles EXPRESS sans erreur, volumes recalculés = métré ; e2e + prod. |
| Export DXF | VALIDÉ | réf. ezdxf (audit sans erreur) ; e2e + prod. |
| DWG, STEP | ABSENT | non proposés : aucune implémentation libre vérifiable |
| Schémas développés (puissance + commande, conventions du cours) : démarrage direct, inverseur, étoile-triangle, monte-charge, va-et-vient, télérupteur | VALIDÉ | prod. 02/12 (planche du monte-charge, 15 schémas et 10 planches dans les TP, ordinateur et Pixel 7) ; simulateur de commande : scénarios vérifiés (auto) ; planche dans les TP et l'éditeur, export SVG (e2e) — 01/12. Unifilaires (tableau, PV autonome, PV réseau, CEI 60617) et pneumatique (ISO 1219-1/-2) : planches ajoutées le 02/12 (auto + e2e) |
| Espaces par filière | VALIDÉ | `/espaces`, liens vérifiés (auto) + e2e + prod. ; « Développement web et mobile » : outil spécialisé non disponible (affiché) |

## Lot 7 — Projets de A à Z
| Exigence | Statut | Preuve |
|---|---|---|
| Dossier complet en 35 rubriques, relié aux éditeurs de la filière (PCB, BIM) | VALIDÉ | auto (banque) ; création de projet depuis la banque e2e + prod. antérieurs |

## Lot 8 — Aláji et Marème
| Exigence | Statut | Preuve |
|---|---|---|
| Aláji : outils par discipline (calcul, simulation, dimensionnement, schémas, PCB, BIM, ombrage) | FONCTIONNEL | auto (outils exécutés sur les moteurs, documents d'autrui refusés) ; IA générative : moteur de règles en production (clé `ANTHROPIC_API_KEY` non fournie) |
| Marème en boutique | VALIDÉ | lots K–M (auto + e2e + prod.) |

## Lot 9 — Boutique
| Exigence | Statut | Preuve |
|---|---|---|
| Rôles : administrateur, vendeur, gérant, préparateur, gestionnaire de stock, client | VALIDÉ | auto (5) + e2e (4 comptes) + prod. |
| Fournisseurs, prix d'achat relevés (source obligatoire), mouvements de stock, marge | VALIDÉ | auto + e2e + prod. |
| Paiement en ligne | ABSENT — décision attendue | aucun encaissement, rien de simulé ; à décider par l'exploitant (prestataire, frais) |

## Lot 10 — Fonctions générales
| Exigence | Statut | Preuve |
|---|---|---|
| Clés d'accès (passkeys, WebAuthn) | VALIDÉ | auto (authentificateur logiciel ES256 : rejeu, origine, UV, autre clé refusés) + e2e (authentificateur virtuel) + prod. (RP ID xamxam-lab.onrender.com) |
| Modbus RTU (maître Web Serial) | FONCTIONNEL | réf. pymodbus octet par octet ; e2e en émulation ; prod. (émulation) ; aucun essai physique |
| MAVLink (télémétrie série, lecture seule) | FONCTIONNEL | réf. pymavlink octet par octet (deux sens) ; e2e en émulation ; aucun contrôleur de vol raccordé |
| Commandes de vol MAVLink, SITL PX4/ArduPilot | ABSENT | binaire SITL officiel d'ArduCopter disponible (firmware.ardupilot.org) ; son téléchargement et son exécution dans l'environnement de travail ont été refusés par le contrôle d'autorisations (02/12) : autorisation de l'exploitant attendue |
| Collaboration : visioconférence | INCOMPLET | fonctionne en réseau local ; serveur TURN requis entre réseaux |
| Édition simultanée (CRDT), tableau blanc | FONCTIONNEL | Yjs : convergence de modifications concurrentes (auto), droits, compactage ; parcours à deux navigateurs (e2e) — 01/12 |
| NDVI Sentinel-2 | VALIDÉ | prod. 02/12 (ordinateur et Pixel 7) ; 02/12 : catalogue STAC Earth Search + images COG AWS Open Data (sans compte) ; lecture par requêtes Range, masque SCL, statistiques ; **recoupé avec GDAL/rasterio** (moyenne 0,26409 et médiane 0,23066 identiques sur 2 601 pixels) ; UTM recoupé avec pyproj (< 2 mm) ; auto (8) + e2e réel ; outil d'Aláji |
| Imagerie NASA GIBS | VALIDÉ | prod. 02/12 (ordinateur et Pixel 7) ; 02/12 : 11 couches vérifiées dans le GetCapabilities (VIIRS, MODIS couleurs naturelles et fausses couleurs, NDVI 8 jours, température de surface, IMERG, humidité du sol AMSR2, inondations, feux) ; requête WMS, image vide signalée, exception WMS rapportée, crédit NASA ; auto (3) + e2e réel ordinateur et Pixel 7 (hôte autorisé dans l'environnement de travail le 02/12) |
| SMAP (données scientifiques) | ABSENT | compte NASA Earthdata (gratuit) à créer par l'exploitant ; humidité du sol AMSR2 disponible via GIBS en attendant |
| Classes virtuelles planifiées | FONCTIONNEL | planification, notification, salle ouverte pendant la séance, .ics (auto) ; vidéo formateur–apprenant (e2e) ; entre réseaux : TURN requis — 01/12 |
| Notifications push (Web Push) | FONCTIONNEL | chiffrement RFC 8291 et signature VAPID vérifiés indépendamment (auto) ; carte des Paramètres (e2e) ; réception sur un appareil réel : À TESTER — 01/12 |
| BLE (Web Bluetooth), LoRa | ABSENT | matériel requis |
| Abonnements | ABSENT — décision attendue | lié au choix du paiement |

## Lot 11 — Tests, production, rapport
| Exigence | Statut | Preuve |
|---|---|---|
| Tests automatisés complets | VALIDÉ | 443 réussis ; e2e locaux réussis (ordinateur et Pixel 7) |
| Vérification en production | VALIDÉ | 20/20 parcours des lots 2 à 10 rejoués le 30/11 sur ordinateur et Pixel 7 (le parcours IoT, échoué en exécution parallèle sur l'instance gratuite, réussi seul sur les deux profils) |
| Application Android / iOS | INCOMPLET | Android compilé, non exécuté sur appareil ; iOS non compilé (pas de machine macOS) ; aucune publication |

## Décisions et éléments attendus de l'exploitant
1. **Paiement et abonnements** : choix du prestataire et des frais (aucune dépense engagée).
2. **IA générative** : clé `ANTHROPIC_API_KEY` (service payant) — sinon le moteur de règles reste actif.
3. **Données satellite** : compte NASA Earthdata (gratuit) pour SMAP ; accès Copernicus pour Sentinel-2.
4. **Matériel** : carte Arduino (téléversement), adaptateur RS485 + équipement Modbus, contrôleur de vol, pour les essais physiques.
5. **Serveur TURN** (visioconférence entre réseaux) et **certificat TLS MQTT**.
6. **Publication mobile** : clé de signature, comptes Google Play / Apple Developer.
