/* views/analytics.js – Verhaltens- & Akzeptanz-Analytics (Block 2) + Spuck- & Unverträglichkeits-Analytics (Block 1), Offline-Cache, Minimierbarkeit und Erklärungs-Popups */
const AN_REPO = 'https://github.com/GrosserLacher/MeowMetrics';
const AN_DAYS = [['14', '14 T.'], ['30', '30 T.'], ['90', '90 T.'], ['365', '365 T.'], ['all', 'Alle']];
const AN_WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const AN_SLOTS = [['night', 'Nacht', '00–05'], ['morning', 'Morgen', '06–11'], ['afternoon', 'Nachm.', '12–17'], ['evening', 'Abend', '18–23']];
const AN_SLOT_LABELS = { night: 'Nacht (00–05)', morning: 'Morgen (06–11)', afternoon: 'Nachmittag (12–17)', evening: 'Abend (18–23)' };
const AN_DISCLAIMER = 'Statistische Korrelationen und Raten sind Entscheidungshilfen für Haushalt und Tierarztgespräch – keine medizinische Diagnose.';

const AN_INFO = {
  ranking: {
    title: 'Sorten-Ranking & Harmonie-Score',
    lines: [
      'Das Ranking vergleicht alle gefütterten Sorten nach Durchschnitts-Bewertung (Ø-Score) oder nach Gruppen-Harmonie-Score.',
      'Der Harmonie-Score (0–100) verhindert, dass ein Futter gut abschneidet, wenn zwei Tiere es lieben, ein Tier es aber komplett verweigert.',
      'Bei Einzel-Mahlzeiten (1 Tier) entspricht der Harmonie-Score dem normierten Ø-Score und wird als „Einzeltier“ markiert.'
    ],
    formula: 'Formel (≥ 2 Tiere, alle Werte auf 0..1 normiert): 55 % Durchschnitt + 30 % niedrigste Einzelbewertung + 15 % Einigkeit (1 − Spreizung) − 35 % Anteil Verweigerungen, skaliert auf 0–100.'
  },
  trend: {
    title: 'Geschmacks-Trend (↑ / → / ↓)',
    lines: [
      'Vergleicht das gewählte Zeitfenster (Standard: 30 Tage) mit dem unmittelbar davorliegenden Zeitraum gleicher Länge.',
      'Erst ab mindestens 3 Bewertungen pro Zeitraum und mindestens 7,5 % Veränderung auf der Skala (entspricht 0,15 Punkten bei 3 Stufen) zeigt der Pfeil nach oben (↑) oder unten (↓).',
      'Sorten ohne Einträge im Vorzeitraum werden als „Neu“ ausgewiesen.'
    ]
  },
  heatmap: {
    title: 'Tageszeit- & Wochentags-Heatmap',
    lines: [
      'Zeigt für alle 7 Wochentage und 4 Tagesblöcke (Nacht 00–05, Morgen 06–11, Nachmittag 12–17, Abend 18–23), wann besser gefressen oder häufiger verweigert wird.',
      'Alle Zeitstempel werden in deiner lokalen Ortszeit ausgewertet.',
      'Gestrichelte Zellen mit Punkt markieren eine geringe Fallzahl (weniger als 3 Einträge). Tippe auf eine Zelle für Details.'
    ]
  },
  fatigue: {
    title: 'Ermüdungseffekt / Abwechslungs-Score',
    lines: [
      'Misst pro Tier und Kategorie, ob direktes Wiederholen derselben Sorte (oder Marke) zu schlechteren Bewertungen führt.',
      'Verglichen wird die erste Gabe nach einer Pause (1×) mit direkten Folgemahlzeiten (2×, 3×, 4+×).',
      'Ein negativer Wert bedeutet: Nach Wiederholungen lässt der Appetit nach – Abwechslung lohnt sich. Für ein belastbares Ergebnis sind mindestens 3 Erst- und 3 Folgemahlzeiten nötig.'
    ]
  },
  brands: {
    title: 'Hersteller- & Marken-Benchmark',
    lines: [
      'Fasst alle Sorten einer Marke im gewählten Zeitraum zusammen.',
      'Die Konstanz (Streuung) zeigt, wie verlässlich eine Marke über ihre Sorten hinweg ankommt: geringe Streuung = konstant gut oder konstant schwach, hohe Streuung = stark sortenabhängig.',
      'Zusätzlich werden Verweigerungsquote und futterrelevante Spuck-Ereignisse binnen 12 Stunden gezählt.'
    ]
  },
  rotation: {
    title: 'Rotations-Compliance & Abwechslungs-Index',
    lines: [
      'Die Katalog-Abdeckung zeigt, welcher Anteil deiner angelegten Sorten im gewählten Zeitraum tatsächlich im Napf gelandet ist.',
      'Der Abwechslungs-Index (0–100) bewertet die Gleichverteilung (basiert auf 1 − HHI): 0 bedeutet immer nur eine einzige Sorte, hohe Werte stehen für eine gleichmäßige Rotation.',
      'Überfällige Sorten sind bereits getestete Sorten, die mindestens 14 Tage nicht mehr gefüttert wurden – sortiert nach Verträglichkeit und guter Bewertung.'
    ]
  },
  matrix: {
    title: 'Akzeptanz-Matrix',
    lines: [
      'Zeigt die durchschnittliche Bewertung jeder Sorte je Tier nebeneinander.',
      'Ein „!“ markiert, dass bei diesem Tier binnen 12 Stunden nach der Sorte futterrelevantes Spucken eingetragen wurde.'
    ]
  },
  radar: {
    title: 'Unverträglichkeits-Radar',
    lines: [
      'Zählt alle Sorten, die in den 12 Stunden vor einem futterrelevanten Spuck-Ereignis im Napf lagen.',
      'Als nicht futterrelevant markierte Kategorien (z. B. Haarballen oder Galle/Gras) werden herausgefiltert.'
    ]
  },
  fooddetail: {
    title: 'Sorten-Detailansicht',
    lines: [
      'Zeigt für eine ausgewählte Sorte die Bewertung jedes einzelnen Tieres sowie 12-Stunden-Spuck-Treffer.',
      'Wenn eine Server-Verbindung besteht, werden zusätzlich Harmonie-Score und Geschmacks-Trend dieser Sorte eingeblendet.'
    ]
  },
  intol_trend: {
    title: 'Spuck-Trend (Tierarzt-Frühwarnsystem)',
    lines: [
      'Zählt Spuck-Ereignisse je Tier in festen Fenstern von 7, 30 und 90 Tagen – unabhängig vom oben gewählten Filterzeitraum.',
      'Die aktuelle Häufigkeit (7 bzw. 30 Tage) wird auf die eigene 90-Tage-Basis normiert: ab 1,4× gilt der Verlauf als „Erhöht“, ab 2,0× als „Sprung“ (Frühwarnhinweis für das Tierarztgespräch).',
      AN_DISCLAIMER
    ],
    formula: 'Verhältnis = aktuelle Rate (Ereignisse/7 T. bzw. /30 T.) geteilt durch die eigene 90-Tage-Durchschnittsrate (erst ab ≥ 2 Ereignissen in 90 Tagen).'
  },
  intol_risk: {
    title: 'Relative Spuck-Rate (Normalisiertes Risiko)',
    lines: [
      'Setzt korrelierte Spuck-Ereignisse (binnen 12 Stunden) ins Verhältnis zur Gesamtzahl der Fütterungen je Sorte oder Marke – so bleiben seltene und häufige Sorten fair vergleichbar.',
      'Sorten mit weniger als 5 Fütterungen werden als „Geringe Fallzahl“ markiert, damit ein einzelner Treffer (1/1 = 100 %) nicht als gesicherter Trigger fehlinterpretiert wird.',
      AN_DISCLAIMER
    ],
    formula: 'Spuck-Rate je 10 Fütterungen = (Spuck-Ereignisse / Fütterungen) × 10; zusätzlich zeigt die 95-%-Wilson-Untergrenze die konservative Risiko-Untergrenze.'
  },
  intol_ingredients: {
    title: 'Zutaten- & Protein-Trigger',
    lines: [
      'Zerlegt Sortennamen automatisch in Zutaten- und Protein-Schlüsselwörter (z. B. Huhn, Rind, Lachs, Ente, Lamm, Känguru, Insekt). Bei Mischsorten wie „Lachs & Huhn“ zählen beide Proteine.',
      'Für jedes Protein werden Fütterungen, korrelierte Spuck-Ereignisse (binnen 12 Stunden), die Spuck-Rate in % und der Vergleich zur Gesamt-Basisrate (Lift) berechnet.',
      'Zutaten mit weniger als 5 Fütterungen tragen den Hinweis „Geringe Fallzahl“.',
      AN_DISCLAIMER
    ]
  },
  intol_latency: {
    title: 'Latenz-Verteilung (Fütterung → Spucken)',
    lines: [
      'Misst für jedes gewertete Spuck-Ereignis die Zeitspanne zur jüngsten vorangegangenen Mahlzeit im 12-Stunden-Fenster und teilt sie in drei Zeitbereiche ein:',
      '0–1 h deutet oft auf Schlingen, zu kaltes Futter oder akute Überladung hin; 1–4 h eher auf Magenreizung/Unverträglichkeit; 4–12 h auf verzögerte Reaktionen.',
      'Zeitstempel-Inkonsistenzen (negative Zeitdifferenzen) fließen nicht in die Buckets ein, sondern werden separat als Datenqualitäts-Hinweis gezählt.',
      AN_DISCLAIMER
    ]
  },
  intol_fasting: {
    title: 'Nüchtern-Erbrechen-Detektor (Galle & Schaum)',
    lines: [
      'Wertet gezielt Spuck-Ereignisse vom Typ „Galle / Schaum / Gras“ (bile_grass) aus – unabhängig vom Schalter für nicht-futterrelevante Kategorien.',
      'Prüft je Ereignis den Abstand zur letzten vorhergehenden Hauptmahlzeit (Futter): Pausen ab 10 Stunden werden als Nüchtern-Auffälligkeit markiert.',
      'Ereignisse ohne dokumentierte vorherige Mahlzeit werden sauber als „ohne vorherige Mahlzeit“ ausgewiesen und nicht als lange Pause verfälscht.',
      AN_DISCLAIMER
    ]
  },
  redflags: {
    title: 'Red-Flag-Checkliste & Kot-Abstand',
    lines: [
      'Regelbasierte, deterministische Warnsignale ohne medizinische Diagnose: Blut/Fremdkörper (7 Tage), ≥ 3× Spucken in 24 h, keine positive Fütterung > 24 h (mit aktiver Trockenfutter-Option: gelber Hinweis ab 36 h, roter Warnhinweis ab 48 h) sowie kein Kotabsatz > 48 h (nur wenn das Kot-Log aktiv genutzt wird: ≥ 2 Einträge in 14 Tagen).',
      'Jeder Hinweis nennt transparent den konkreten Datenpunkt, der ihn ausgelöst hat.',
      AN_DISCLAIMER
    ]
  },
  quality: {
    title: 'Datenqualitäts- & Konfidenz-Ampel',
    lines: [
      'Schützt vor Fehlinterpretationen bei kleinen Stichproben: niedrig (n < 5 oder ohne Tierzuordnung), mittel (5 ≤ n < 15), hoch (n ≥ 15).',
      'Prüft zusätzlich den Anteil an Einträgen ohne Tierzuordnung („Unbekannt“), fehlende/ungültige Zeitstempel sowie negative Latenz-Deltas.'
    ]
  },
  events: {
    title: 'Event-Overlays im Zeitstrahl',
    lines: [
      'Legt Kontext-Ereignisse (Futterwechsel, Wurmkur, Medikament, Stress-Event, Tierarztbesuch) sowie bestehende Impfungen und Behandlungen zeitlich über deine Auswertungen.',
      'Haushalts-Ereignisse gelten für alle Tiere und erscheinen auch im Tierarzt-1-Seiten-Anamnesebogen.'
    ]
  },
  gallery: {
    title: 'Foto-Vergleichs-Timeline',
    lines: [
      'Zeigt alle Spuck- und Kot-Fotos chronologisch an (optional auch Haut-, Wund- und Ohren-Befunde über den Typ-Filter) – ideal für das Tierarztgespräch.',
      'Tippe auf ein Foto für die Vollbild-Ansicht oder wähle zwei Fotos über „Vergleichen“, um sie direkt nebeneinander anzuzeigen.'
    ]
  },
  vetsummary: {
    title: 'Tierarzt-1-Seiten-Anamnesebogen',
    lines: [
      'Erzeugt automatisch ein kompaktes A4-Blatt pro Tier (30 oder 90 Tage) mit Gewichtsverlauf, aktiven Medikamenten/Impfungen, Top-3-Verdächtigen inkl. Konfidenz (n), Spuck-/Kot-Frequenz, Red-Flags und Kontext-Ereignissen.',
      'Fotos werden aus Platz- und Datenschutzgründen nicht mitgedruckt; stattdessen erscheint ein Hinweis auf die Anzahl der Fotos in der App-Galerie.'
    ]
  },
  vomit_meta: {
    title: 'Optionale Spuck-Metadaten',
    lines: [
      'Mit den Schnell-Chips hältst du Menge, Konsistenz und Auffälligkeiten (Haare, Futterstücke, Blut, Fremdkörper) ohne Tipparbeit fest.',
      'Alle Felder sind optional. „Blut“ und „Fremdkörper“ lösen automatisch einen Red-Flag-Hinweis aus und erscheinen im Verlauf, in der Foto-Timeline und im Tierarzt-1-Pager.'
    ]
  },
  stool_quick: {
    title: '1-Tap Kot-Log',
    lines: [
      'Ein Tipp auf Normal (Bristol 4), Weich (5), Flüssig (7) oder Hart (1) speichert den Kotabsatz sofort mit der aktuellen Uhrzeit.',
      'Daraus berechnet die App u. a. die Stunden seit dem letzten Kotabsatz und erkennt – sobald das Kot-Log aktiv genutzt wird – Pausen über 48 Stunden.'
    ]
  },
  detailreport: {
    title: 'Detailbericht zusammenstellen',
    lines: [
      'Stellt einen ausführlichen Tierarztbericht nach Kategorien, Tieren und frei wählbarem Zeitraum zusammen – optional inklusive Spuck-Auswertungen und zeitlich gemischter Ansicht.',
      'Der Bericht lässt sich als PDF speichern (im Lokalmodus als HTML), direkt drucken oder über die hinterlegte Praxis-E-Mail versenden.'
    ]
  },
  pet_profile: {
    title: 'Stammdaten',
    lines: [
      'Hier pflegst du Name, Tierart, Anzeigereihenfolge, Avatar-Farbe, Geburtstag und optional ein eigenes Foto.',
      'Änderungen am Namen oder der Reihenfolge gelten sofort überall in der App; das Alter wird automatisch aus dem Geburtstag berechnet.'
    ]
  },
  pet_hero: {
    title: 'Header-Tier',
    lines: [
      'Legt für jedes angelegte Tier den illustrierten Avatar im Begrüßungsbanner der Startseite fest (morgens, tagsüber, abends, nachts).',
      'An normalen Tagen wechselt die Startseite zufällig zwischen den zugewiesenen Tieren. Am Tiergeburtstag steht das Geburtstagstier mit Geschenk im Vordergrund und die übrigen Tiere im Hintergrund; an Weihnachten versammeln sich alle Tiere um den Christbaum. Tiere mit „Keine“ bleiben komplett ausgeblendet.'
    ]
  },
  look_theme: {
    title: 'Erscheinungsbild',
    lines: [
      'Schaltet zwischen automatischem System-Modus, hellem und dunklem Design um.',
      'Hell- und Dunkelmodus speichern jeweils eigene Farbpaletten pro Benutzerkonto.'
    ]
  },
  look_nav: {
    title: 'Navigation',
    lines: [
      'Steuert im Browser, ob die Hauptnavigation als kompakte Seitenleiste oder als untere App-Leiste erscheint.',
      'Bei „Automatisch“ wählt die App im Browser die Seitenleiste und als installierte PWA die untere Leiste.'
    ]
  },
  look_presets: {
    title: 'Farbthemen',
    lines: [
      'Bietet aufeinander abgestimmte Farbthemen für Hell- und Dunkelmodus als Ausgangsbasis.',
      'Alle Farben lassen sich danach im Bereich „Farben“ einzeln weiter anpassen.'
    ]
  },
  look_colors: {
    title: 'Farben',
    lines: [
      'Passt einzelne Design-Farben (Hintergrund, Karten, Menüleiste, Text, Akzent, Bewertungen und Statusleiste) direkt für den gerade aktiven Modus an.',
      'Die Änderungen gelten nur für dein eigenes Benutzerkonto.'
    ]
  },
  look_font: {
    title: 'Schrift',
    lines: [
      'Wählt Schriftarten für Überschriften und Fließtext sowie die Grundschriftgröße (13–19 px) für bessere Lesbarkeit.'
    ]
  },
  look_lang: {
    title: 'Sprache',
    lines: [
      'Stellt die Sprache der gesamten Oberfläche sowie der CSV- und PDF-Exporte sofort um (Deutsch / English).'
    ]
  },
  look_input: {
    title: 'Eingabe',
    lines: [
      'Konfiguriert die Tier-Vorauswahl beim Füttern, das Verhalten von „Wie zuletzt füttern“ sowie die Wischgesten im Tagebuch.',
      'Wer keine Wischgesten möchte, kann sie hier auf „Aus“ stellen und ausschließlich das 3-Punkte-Menü nutzen.'
    ]
  },
  look_photos: {
    title: 'Tierbilder',
    lines: [
      'Wenn aktiv, werden hinterlegte Tierfotos überall anstelle der farbigen Initialen-Avatare angezeigt (z. B. Startseite, Chips und Tagebuch).'
    ]
  },
  look_hero: {
    title: 'Header-Tier',
    lines: [
      'Hier weist du jedem angelegten Tier direkt seinen illustrierten Avatar für die Startseite zu (je nach Tierart Katze oder Hund, oder „Keine“ zum Ausblenden).',
      'An normalen Tagen wechselt der Header zufällig zwischen den aktiven Tieren. Am Tiergeburtstag steht das Geburtstagstier mit Geschenk im Vordergrund und die anderen im Hintergrund; an Weihnachten versammeln sich alle Tiere um den Christbaum.'
    ]
  },
  look_seasonal: {
    title: 'Jahreszeitliche Events',
    lines: [
      'Steuert die jahreszeitlichen Szenen im Header (Adventssocke ab 1. Dez., täglich wachsender Christbaum ab 2. Advent, Tiere um den Baum an Weihnachten, Geschenke am 24. oder 25.12., Silvester-Feuerwerk ohne Tier, Geburtstagsgeschenk) sowie den Dezember-Schneefall.',
      'Über die Event-Vorschau kannst du alle Zustände jederzeit live testen und wieder auf das echte Datum zurücksetzen.'
    ]
  },
  push_web: {
    title: 'Push-Benachrichtigungen',
    lines: [
      'Sendet Web-Push-Erinnerungen (VAPID) bei ausbleibender Fütterung, Geburtstagen, fälligen Impfungen, Behandlungsintervallen, knappen Vorräten und roten Warnsignalen.',
      'Erfordert HTTPS und eine erteilte Benachrichtigungs-Berechtigung im Browser bzw. der installierten PWA.'
    ]
  },
  push_local: {
    title: 'Erinnerungen auf diesem Gerät',
    lines: [
      'Plant lokale Android-Benachrichtigungen direkt auf dem Gerät – ganz ohne Google-Dienste oder externen Push-Server.',
      'Nach jeder Datenänderung und jedem Server-Abgleich werden die Alarme automatisch neu berechnet.'
    ]
  },
  push_test: {
    title: 'Testbenachrichtigung',
    lines: [
      'Löst nach wenigen Sekunden eine Beispiel-Benachrichtigung je Kategorie aus, um Berechtigungen und Ton/Anzeige zu prüfen.'
    ]
  },
  push_hints: {
    title: 'Hinweise zu Erinnerungen',
    lines: [
      'Enthält Tipps zur Android-Akku-Optimierung und erklärt, wann geplante Erinnerungen automatisch aktualisiert werden.'
    ]
  },
  bak_db: {
    title: 'Datensicherung',
    lines: [
      'Erstellt eine konsistente Sicherung aller Daten (auf dem Server als SQLite-.db für Admins; im Lokalmodus als vollständiges ZIP inkl. Fotos mit Zusammenführen- und Wiederherstellen-Option).'
    ]
  },
  bak_export: {
    title: 'Export',
    lines: [
      'Exportiert Fütterungen als Excel-kompatible CSV-Datei oder sämtliche Bereiche (Tiere, Vorfälle, Medikamente, Messwerte, Impfungen, Behandlungen) gebündelt als CSV-ZIP.'
    ]
  },
  bak_sync: {
    title: 'Synchronisation',
    lines: [
      'Zeigt den Verbindungsstatus sowie offline zwischengespeicherte Einträge und erlaubt einen sofortigen manuellen Abgleich mit dem Server.'
    ]
  },
  bak_pending: {
    title: 'Wartet auf Synchronisation',
    lines: [
      'Listet Einträge auf, die offline erfasst wurden und beim nächsten Serverkontakt automatisch übertragen werden. Nicht mehr benötigte Einträge lassen sich hier verwerfen.'
    ]
  },
  bak_link: {
    title: 'Server-Verbindung',
    lines: [
      'Verknüpft eine lokale Android-Datenbank optional mit einem MeowMetrics-Server für bidirektionalen HLC-Abgleich (Zusammenführen, Hochladen oder Herunterladen).'
    ]
  },
  acc_local: {
    title: 'Lokaler Modus',
    lines: [
      'Alle Daten werden ausschließlich lokal auf diesem Gerät gespeichert – ohne Benutzerkonto. Über „Zur Moduswahl“ kannst du jederzeit wieder in den Server-Modus wechseln.'
    ]
  },
  acc_me: {
    title: 'Konto',
    lines: [
      'Zeigt den aktuell angemeldeten Benutzer und erlaubt das Abmelden (in der Android-App zusätzlich den Serverwechsel).'
    ]
  },
  acc_pw: {
    title: 'Passwort ändern',
    lines: [
      'Ändert dein Anmeldepasswort (mindestens 8 Zeichen). Aus Sicherheitsgründen werden alle anderen angemeldeten Geräte sowie der Foto-Schlüssel dabei zurückgesetzt.'
    ]
  },
  acc_users: {
    title: 'Benutzer verwalten',
    lines: [
      'Ermöglicht Administratoren, Haushaltsmitglieder umzubenennen, Passwörter zurückzusetzen, Admin-Rechte zu vergeben oder Konten zu entfernen (bestehende Einträge bleiben erhalten).'
    ]
  },
  acc_add: {
    title: 'Neuen Benutzer anlegen',
    lines: [
      'Erstellt ein weiteres Konto für deinen Haushalt. Bei mehreren Benutzern wird an Einträgen angezeigt, wer sie erfasst hat; jeder Benutzer hat eigene Funktions- und Design-Einstellungen.'
    ]
  },
  pet_nutrition: {
    title: 'Ernährung & Kalorienbedarf',
    lines: [
      'Berechnet den täglichen Energiebedarf nach den anerkannten veterinärmedizinischen Standardformeln (NRC 2006 / WSAVA / FEDIAF).',
      'Basis ist der letzte Gewichtswert (oder bei Gewichtsreduktion das Zielgewicht). Richtwert – ersetzt keine tierärztliche Ernährungsberatung.'
    ],
    formula: 'RER = 70 × (Gewicht in kg)^0,75 · DER = RER × Faktor (Katze: 0,8–2,5 · Hund: 1,0–2,5)'
  },
  pet_sitter: {
    title: 'Sitter-Hinweise',
    lines: [
      'Speichert Fütterungsroutine, Medikationstrick und Besonderheiten/Verstecke speziell für den Katzensitter-Notfallpass.',
      'Alle Angaben erscheinen automatisch im Live-Sitter-Link und im druckbaren 1-Seiten-Notfall-PDF.'
    ]
  },
  food_nfe: {
    title: 'NFE- & Kalorienrechner',
    lines: [
      'Berechnet Kohlenhydrate (NFE) aus der Weender-Analyse sowie den NFE-Anteil in der Trockensubstanz (wichtiger Richtwert für Diabetiker-Katzen, meist ≤ 10 %).',
      'Wenn kein Herstellerwert für kcal/100g vorliegt, wird die umsetzbare Energie automatisch nach den Modifizierten Atwater-Faktoren (NRC/AAFCO) berechnet.'
    ],
    formula: 'NFE = 100 − Protein − Fett − Rohfaser − Rohasche − Feuchtigkeit · NFE i.Tr. = NFE / (100 − Feuchtigkeit) × 100 · kcal/100g = P×3,5 + F×8,5 + NFE×3,5'
  },
  shopping_finder: {
    title: 'Supermarkt-Einkaufs-Finder (Experimentell)',
    lines: [
      'Filtert alle gespeicherten Sorten komplett offline nach Mehrkatzen-Akzeptanz, 12h-Verträglichkeit, Konsistenz, NFE und Preis.',
      'Bewertungen aus deiner konfigurierten Stammdaten-Skala (2–7 Stufen) werden transparent auf 1–5 ★ umgerechnet, damit alle historischen Einträge sofort nutzbar sind.'
    ],
    formula: 'Sterne (1–5) = 1 + ((Ø Bewertung − 1) / (MaxStufe − 1)) × 4'
  },
  sitter_live: {
    title: 'Sitter-Pass & Live-Übergabe',
    lines: [
      'Erzeugt einen nicht erratbaren 1-Klick-Link (256-Bit-Token) und QR-Code. Der Sitter öffnet die Seite direkt im Smartphone-Browser ohne App und ohne Login.',
      'Das 1-Seiten-Notfall-PDF (inkl. QR-Code) lässt sich in Android & PWA direkt teilen oder im Browser herunterladen.'
    ]
  },
  sitter_contacts: {
    title: 'Notfallkontakte',
    lines: [
      'Hinterlegt deinen Kontakt, einen lokalen Ersatzkontakt (z. B. Nachbar mit Ersatzschlüssel) und optional eine 24h-Tierklinik für Direktwahl-Buttons im Sitter-Pass.'
    ]
  },
  sitter_locations: {
    title: 'Haushalt & Lagerorte',
    lines: [
      'Beschreibt, wo Futter, Wasser, Katzenklo, Transportbox und Müllbeutel zu finden sind, damit sich der Sitter sofort zurechtfindet.'
    ]
  },
  sitter_tasks: {
    title: 'Tages-Checkliste',
    lines: [
      'Definiert die täglichen Aufgaben (Fütterung, Wasser, Medikation, Katzenklo), die der Sitter per Tap mit Zeitstempel abhaken kann.'
    ]
  },
  sitter_privacy: {
    title: 'Datenschutz & Automatik',
    lines: [
      'Steuert die automatische DSGVO-Löschung alter Sitter-Logs nach X Tagen, den optionalen Übertrag abgehakter Aufgaben ins Tagebuch und Push-Benachrichtigungen an dich.'
    ]
  },
  pet_ident: {
    title: 'Identifikation',
    lines: [
      'Speichert Rasse, Fellfarbe, Lebensart, Geschlecht/Kastration, besondere Kennzeichen sowie Mikrochip-Nummer, Implantationsdatum und -stelle.',
      'Alle Angaben erscheinen in der schreibgeschützten Tierinfo und im Tierarztbericht – hilfreich bei Notfällen oder TASSO-Abfragen.'
    ]
  },
  pet_emerg: {
    title: 'Notfall-Info',
    lines: [
      'Hält Allergien, Unverträglichkeiten, chronische Diagnosen und dauerhafte Medikation griffbereit fest.',
      'Die Felder sind gegen versehentliches Überschreiben gesperrt und werden über „Bearbeiten“ entsperrt.'
    ]
  },
  pet_vet: {
    title: 'Tierarzt',
    lines: [
      'Ordnet dem Tier seine Stammpraxis (aus Mehr → Tierarztpraxen) und optional die behandelnde Ärztin bzw. den Arzt zu.',
      'Die hinterlegte Praxis-E-Mail wird beim Versenden von Berichten automatisch als Empfänger vorgeschlagen.'
    ]
  },
  pet_vet_visits: {
    title: 'Tierarztbesuche',
    lines: [
      'Verwaltet geplante und vergangene Tierarztbesuche direkt beim Tier – getrennt von laufenden Behandlungen und Post-OP-Erinnerungen.',
      'Termine mit aktivem Kalender-Schalter erscheinen automatisch im lokalen Android-Kalender bzw. im abonnierbaren .ics-Feed (ohne Uhrzeit immer ganztägig).'
    ]
  },
  cal_sync: {
    title: 'Kalender-Sync (lokal)',
    lines: [
      'Überträgt Geburtstage (jährlich), Impfungen (geplant und fällig) sowie für den Kalender markierte Termine wie geplante Tierarztbesuche still in den lokalen Android-Kalender „MeowMetrics“.',
      'Fütterungen, Präparate, Messwerte und Behandlungs-Intervalle werden bewusst nicht in den Kalender geschrieben. Vergangene Termine bleiben erhalten.',
      'Nutze bei verbundenem Server entweder den lokalen Sync oder den Server-.ics-Feed (z. B. über Nextcloud/ICSx⁵), um Duplikate zu vermeiden.'
    ]
  },
  cal_feed: {
    title: 'Kalender-Sync (Server-Feed .ics)',
    lines: [
      'Stellt einen schreibgeschützten RFC-5545-.ics-Feed über ein geheimes Token bereit – direkt abonnierbar in Nextcloud Kalender, Apple Kalender, Thunderbird oder ICSx⁵.',
      'Der QR-Code wird vollständig offline im Browser erzeugt. Private Notizen sind aus Datenschutzgründen standardmäßig ausgeblendet.',
      'Geburtstage erscheinen immer jährlich; vergangene Termine werden nicht automatisch gelöscht.'
    ]
  },
  pet_vac: {
    title: 'Impfpass',
    lines: [
      'Dokumentiert verabreichte und geplante Impfungen inkl. Gültigkeitsdauer und Ablaufstatus.',
      'Für geplante oder ablaufende Impfungen erinnert dich die App automatisch (14 Tage, 3 Tage vorher und am Tag selbst).'
    ]
  },
  pet_val: {
    title: 'Messwerte & Messfelder',
    lines: [
      'Verfolgt Gewicht, Temperatur oder eigene Messfelder als zeitlichen Verlaufsgraph.',
      'Messwerte fließen optional in den Detailbericht sowie als Gewichtsverlauf in den Tierarzt-1-Seiten-Anamnesebogen ein.'
    ]
  },
  pet_treat: {
    title: 'Behandlungen & Post-OP',
    lines: [
      'Begleitet laufende Behandlungen oder Post-OP-Phasen mit Intervall-Erinnerungen und kurzen Verlaufs-Logs (Medikament, Wundkontrolle, Futteraufnahme).',
      'Nach dem Abschließen wird die Behandlung archiviert und bleibt im Verlauf einsehbar.'
    ]
  },
  bristol: {
    title: 'Bristol-Stuhlform',
    lines: [
      'Die 7-stufige Skala hilft, die Kot-Konsistenz einheitlich zu dokumentieren: 1–2 = zu hart/Verstopfung, 3–4 = normal/ideal, 5 = weich, 6–7 = breiig bis flüssig (Durchfall).',
      'Sie dient der Orientierung und Verlaufskontrolle für das Tierarztgespräch.'
    ]
  },
  vomit_type: {
    title: 'Was wurde erbrochen?',
    lines: [
      'Unterscheidet zwischen futterrelevanten Ereignissen (z. B. unverdautes Futter) und nicht futterrelevanten Ursachen (z. B. Haarballen oder Galle/Gras).',
      'Nur futterrelevante Kategorien fließen standardmäßig in die 12-Stunden-Futterzuordnung und das Unverträglichkeits-Radar ein.'
    ]
  }
};

const AN = { mem: {}, inflight: {} };
const AN_INT = { mem: {}, inflight: {} };
const AN_SIG = { mem: {}, inflight: {} };

const anClientTz = () => {
  try {
    const z = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (z) return z;
  } catch (_) {}
  return String(-new Date().getTimezoneOffset());
};

function anKey(opts) {
  const k = opts.kind || 'food';
  const aid = opts.animalId != null ? String(opts.animalId) : 'all';
  const d = opts.days || 'all';
  const hd = opts.hideDeleted ? '1' : '0';
  return `${k}|${aid}|${d}|${hd}`;
}

function anIntKey(opts) {
  const inr = opts.includeNonRelevant ? '1' : '0';
  const inu = opts.includeUnknown ? '1' : '0';
  return `${anKey(opts)}|${inr}|${inu}`;
}

function anCurrentOpts() {
  const c = S.an.cat && S.an.cat !== 'all' ? catByName(S.an.cat) : null;
  return {
    kind: S.an.kind || 'food',
    animalId: c ? c.id : null,
    days: S.an.days || '30',
    hideDeleted: !!HD,
    includeNonRelevant: !!S.an.incNonRel,
    includeUnknown: !!S.an.incUnknown,
  };
}

async function anReadIdb(key) {
  if (!HAVE_IDB) return null;
  try { return await IDB.get('an:' + key); } catch (_) { return null; }
}

function anWriteIdb(key, data) {
  if (!HAVE_IDB || BACKEND.local) return;
  IDB.set('an:' + key, { data, cachedAt: Date.now() }).catch(() => {});
}

async function anFetch(opts, force) {
  if (BACKEND.local || !ME) return null;
  const key = anKey(opts);
  const existing = AN.mem[key];
  if (!force && existing && !existing.stale && !existing.loading) return existing;
  if (AN.inflight[key]) return AN.inflight[key];

  AN.mem[key] = { ...(existing || {}), loading: true };
  const q = new URLSearchParams({
    kind: opts.kind || 'food',
    days: opts.days || 'all',
    hide_deleted: opts.hideDeleted ? 'true' : 'false',
    tz: anClientTz(),
  });
  if (opts.animalId != null) q.set('animal_id', String(opts.animalId));

  const p = (async () => {
    try {
      const data = await API('GET', '/api/analytics/behavior?' + q.toString());
      const entry = { data, offline: false, cachedAt: Date.now(), stale: false, loading: false, missingCache: false };
      AN.mem[key] = entry;
      anWriteIdb(key, data);
      return entry;
    } catch (e) {
      if (e && e.offline) {
        const hit = await anReadIdb(key);
        if (hit && hit.data) {
          const entry = { data: hit.data, offline: true, cachedAt: hit.cachedAt || Date.now(), stale: false, loading: false, missingCache: false };
          AN.mem[key] = entry;
          return entry;
        }
        const entry = { data: null, offline: true, cachedAt: 0, stale: false, loading: false, missingCache: true };
        AN.mem[key] = entry;
        return entry;
      }
      const entry = { ...(existing || {}), loading: false, stale: false, error: (e && e.message) || 'Fehler' };
      AN.mem[key] = entry;
      return entry;
    } finally {
      delete AN.inflight[key];
      if (ME) {
        if (S.sh && S.sh.t === 'feed') {
          const rb = $('#feed-rot-box');
          if (rb && typeof feedRotationInner === 'function') rb.innerHTML = feedRotationInner(S.sh);
        } else if ((S.tab === 'hist' && S.hist === 'stats') || (S.tab === 'more' && S.more === 'catalog')) {
          render();
        }
      }
    }
  })();
  AN.inflight[key] = p;
  return p;
}

async function anIntFetch(opts, force) {
  if (BACKEND.local || !ME || !ft('vomit')) return null;
  const key = anIntKey(opts);
  const existing = AN_INT.mem[key];
  if (!force && existing && !existing.stale && !existing.loading) return existing;
  if (AN_INT.inflight[key]) return AN_INT.inflight[key];

  AN_INT.mem[key] = { ...(existing || {}), loading: true };
  const q = new URLSearchParams({
    kind: opts.kind || 'food',
    days: opts.days || 'all',
    hide_deleted: opts.hideDeleted ? 'true' : 'false',
    include_non_relevant: opts.includeNonRelevant ? 'true' : 'false',
    include_unknown: opts.includeUnknown ? 'true' : 'false',
    tz: anClientTz(),
  });
  if (opts.animalId != null) q.set('animal_id', String(opts.animalId));

  const p = (async () => {
    try {
      const data = await API('GET', '/api/analytics/intolerance?' + q.toString());
      const entry = { data, offline: false, cachedAt: Date.now(), stale: false, loading: false, missingCache: false };
      AN_INT.mem[key] = entry;
      anWriteIdb('int:' + key, data);
      return entry;
    } catch (e) {
      if (e && e.offline) {
        const hit = await anReadIdb('int:' + key);
        if (hit && hit.data) {
          const entry = { data: hit.data, offline: true, cachedAt: hit.cachedAt || Date.now(), stale: false, loading: false, missingCache: false };
          AN_INT.mem[key] = entry;
          return entry;
        }
        const entry = { data: null, offline: true, cachedAt: 0, stale: false, loading: false, missingCache: true };
        AN_INT.mem[key] = entry;
        return entry;
      }
      const entry = { ...(existing || {}), loading: false, stale: false, error: (e && e.message) || 'Fehler' };
      AN_INT.mem[key] = entry;
      return entry;
    } finally {
      delete AN_INT.inflight[key];
      if (ME && S.tab === 'hist' && S.hist === 'stats') {
        render();
      }
    }
  })();
  AN_INT.inflight[key] = p;
  return p;
}

const AN_INTOL_FKEYS = ['an_intol_trend', 'an_intol_risk', 'an_intol_ingredients', 'an_intol_latency', 'an_intol_fasting'];
const AN_BEH_FKEYS = ['an_ranking', 'an_heatmap', 'an_fatigue', 'an_brands', 'an_rotation'];
const anAnyIntolOn = () => ft('vomit') && AN_INTOL_FKEYS.some(ft);
const anAnyBehOn = () => AN_BEH_FKEYS.some(ft);

function anSigKey(opts) {
  const aid = opts && opts.animalId != null ? String(opts.animalId) : 'all';
  const d = (opts && opts.days) || '30';
  return `${aid}|${d}|${ft('dry_food_always') ? '1' : '0'}`;
}

async function anSigFetch(opts, force) {
  if (BACKEND.local || !ME) return null;
  const key = anSigKey(opts);
  const existing = AN_SIG.mem[key];
  if (!force && existing && !existing.stale && !existing.loading) return existing;
  if (AN_SIG.inflight[key]) return AN_SIG.inflight[key];

  AN_SIG.mem[key] = { ...(existing || {}), loading: true };
  const q = new URLSearchParams({
    days: (opts && opts.days) || '30',
    include_health_events: 'true',
    dry_food_always: ft('dry_food_always') ? 'true' : 'false',
    tz: anClientTz(),
  });
  if (opts && opts.animalId != null) q.set('animal_id', String(opts.animalId));

  const p = (async () => {
    try {
      const data = await API('GET', '/api/analytics/health-signals?' + q.toString());
      const entry = { data, offline: false, cachedAt: Date.now(), stale: false, loading: false, missingCache: false };
      AN_SIG.mem[key] = entry;
      anWriteIdb('sig:' + key, data);
      return entry;
    } catch (e) {
      if (e && e.offline) {
        const hit = await anReadIdb('sig:' + key);
        if (hit && hit.data) {
          const entry = { data: hit.data, offline: true, cachedAt: hit.cachedAt || Date.now(), stale: false, loading: false, missingCache: false };
          AN_SIG.mem[key] = entry;
          return entry;
        }
        const entry = { data: null, offline: true, cachedAt: 0, stale: false, loading: false, missingCache: true };
        AN_SIG.mem[key] = entry;
        return entry;
      }
      const entry = { ...(existing || {}), loading: false, stale: false, error: (e && e.message) || 'Fehler' };
      AN_SIG.mem[key] = entry;
      return entry;
    } finally {
      delete AN_SIG.inflight[key];
      if (ME && (S.tab === 'today' || (S.tab === 'hist' && S.hist === 'stats'))) {
        render();
      }
    }
  })();
  AN_SIG.inflight[key] = p;
  return p;
}

function anSigGet(opts) {
  if (BACKEND.local) return { localOnly: true };
  const key = anSigKey(opts);
  const entry = AN_SIG.mem[key];
  if (!entry || (entry.stale && !entry.loading)) {
    anSigFetch(opts, false);
  }
  return AN_SIG.mem[key] || { loading: true };
}

function anGet(opts) {
  if (BACKEND.local) return { localOnly: true };
  const key = anKey(opts);
  const entry = AN.mem[key];
  if (!entry || (entry.stale && !entry.loading)) {
    anFetch(opts, false);
  }
  return AN.mem[key] || { loading: true };
}

function anIntGet(opts) {
  if (BACKEND.local) return { localOnly: true };
  if (!anAnyIntolOn()) return null;
  const key = anIntKey(opts);
  const entry = AN_INT.mem[key];
  if (!entry || (entry.stale && !entry.loading)) {
    anIntFetch(opts, false);
  }
  return AN_INT.mem[key] || { loading: true };
}

function anInvalidate(isOnline) {
  Object.values(AN.mem).forEach(x => { if (x) x.stale = true; });
  Object.values(AN_INT.mem).forEach(x => { if (x) x.stale = true; });
  Object.values(AN_SIG.mem).forEach(x => { if (x) x.stale = true; });
  if (BACKEND.local || !ME) return;
  if (isOnline && S.tab === 'today') {
    anSigFetch({ animalId: null, days: '30' }, true);
  }
  if (isOnline && S.tab === 'hist' && S.hist === 'stats') {
    const opts = anCurrentOpts();
    anFetch(opts, true);
    if (anAnyIntolOn()) anIntFetch(opts, true);
    anSigFetch(opts, true);
  }
}

function anReconnect() {
  Object.values(AN.mem).forEach(x => { if (x) x.stale = true; });
  Object.values(AN_INT.mem).forEach(x => { if (x) x.stale = true; });
  Object.values(AN_SIG.mem).forEach(x => { if (x) x.stale = true; });
  if (BACKEND.local || !ME) return;
  if (S.tab === 'today') {
    anSigFetch({ animalId: null, days: '30' }, true);
  }
  if (S.tab === 'hist' && S.hist === 'stats') {
    const opts = anCurrentOpts();
    anFetch(opts, true);
    if (anAnyIntolOn()) anIntFetch(opts, true);
    anSigFetch(opts, true);
  }
}

function anBrandMap(kind) {
  if (BACKEND.local || !ME || !ft('stats') || !ft('an_brands')) return {};
  const entry = anGet({ kind, animalId: null, days: 'all', hideDeleted: !!HD });
  const list = (entry && entry.data && entry.data.brands) || [];
  const out = {};
  list.forEach(b => { out[b.manufacturer_name] = b; });
  return out;
}

function anOverdueForFeed(kind) {
  if (BACKEND.local || !ME || !ft('stats') || !ft('an_rotation') || !['food', 'snack', 'drink'].includes(kind)) return [];
  const entry = anGet({ kind, animalId: null, days: 'all', hideDeleted: !!HD });
  const list = (entry && entry.data && entry.data.rotation && entry.data.rotation.overdue_foods) || [];
  const useInv = typeof invOn === 'function' && invOn(kind);
  return list.filter(x => {
    if (!x.in_catalog || !x.manufacturer_id || !x.food_id || x.vomit_hits !== 0) return false;
    if (useInv) {
      const it = typeof invItem === 'function' ? invItem(x.food_id) : null;
      if (!it || !(Number(it.current_stock) > 0)) return false;
    }
    return true;
  }).slice(0, 3);
}

/* ---------- UI-Bausteine (inkl. einheitlichem Minimier-Pattern) ---------- */
const anInfoBtn = (key, title) => `<button type="button" class="ib info-btn" data-a="aninfo" data-k="${key}" aria-label="Erklärung: ${esc(title)}" title="Erklärung anzeigen">${ico('info', 16)}</button>`;
const anIsOpen = key => !!(S.an && S.an.open && S.an.open[key]);

function cardInfo(title, infoKey, body, cls = '', id = '', meta = '', collapsible = true) {
  if (!collapsible) {
    return `<section class="card ${cls}"${id ? ` id="${id}"` : ''}><div class="row between nowrap an-head" style="margin-bottom:10px"><h2>${title}</h2>${anInfoBtn(infoKey, title)}</div>${body}</section>`;
  }
  const open = anIsOpen(infoKey);
  const secId = id || ('an-card-' + infoKey);
  const bodyId = 'an-body-' + infoKey;
  return `<section class="card an-card ${cls}${open ? ' is-open' : ''}" id="${secId}">
    <div class="row between nowrap an-head">
      <button type="button" class="row nowrap grow an-coll-tog" data-a="ancoll" data-k="${infoKey}" aria-expanded="${open ? 'true' : 'false'}" aria-controls="${bodyId}">
        <span class="ib sm">${ico(open ? 'back' : 'chev', 15)}</span>
        <span class="an-coll-title"><h2>${title}</h2>${meta ? `<span class="an-coll-meta">${meta}</span>` : ''}</span>
      </button>
      ${anInfoBtn(infoKey, title)}
    </div>
    ${open ? `<div class="an-coll-body" id="${bodyId}">${body}</div>` : ''}
  </section>`;
}

const anPct = v => v == null ? '–' : Math.round(v * 100) + ' %';
const anPctDirect = v => v == null ? '–' : nf(Math.round(v * 10) / 10) + ' %';
const anCls = norm => norm == null ? 'neutral' : norm >= 0.72 ? 'good' : norm >= 0.42 ? 'ok' : 'bad';
const anRiskCls = pct => pct == null ? 'neutral' : pct >= 25 ? 'bad' : pct >= 10 ? 'ok' : 'good';
const anConfBadge = (level, n) => {
  const cls = level === 'high' ? 'good' : level === 'medium' ? 'ok' : 'neutral';
  const lbl = level === 'high' ? 'hoch' : level === 'medium' ? 'mittel' : 'niedrig';
  return pill(`Konfidenz ${lbl} · n=${n}`, cls);
};
const anFmtStamp = iso => {
  if (!iso) return '–';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString(LOCALE(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

function anTrendPill(tr) {
  if (!tr) return '';
  if (tr.direction === 'new') return pill('Neu', 'ok');
  if (tr.insufficient_data || !tr.symbol) return pill('Trend: wenig Daten', 'neutral');
  const sign = tr.delta_score > 0 ? '+' : '';
  const c = tr.direction === 'up' ? 'good' : tr.direction === 'down' ? 'bad' : 'neutral';
  const deltaTxt = tr.delta_score != null && tr.direction !== 'stable' ? ` ${sign}${tr.delta_score.toFixed(2)}` : '';
  return pill(`${tr.symbol}${deltaTxt}`, c);
}

function anLocalOnlyCard() {
  return card('Erweiterte Server-Analytics',
    `<p class="muted">Die erweiterten Verhaltens-, Akzeptanz- sowie Spuck- &amp; Unverträglichkeits-Auswertungen (Heatmap, Ermüdungseffekt, Harmonie-Score, Marken-Benchmark, Protein-Trigger, Latenz-Verteilung, Nüchtern-Erbrechen-Detektor, Relative Spuck-Rate und 7/30/90-Tage-Trend) stehen nur mit einer Server-Verbindung zur Verfügung.</p>
    <p class="muted fine" style="margin-top:6px">Verbinde die App mit einem MeowMetrics-Server oder nutze die Web-App (PWA), um alle Module inklusive Offline-Zwischenspeicher zu verwenden.</p>
    <div style="margin-top:12px"><a class="btn sm primary" href="${AN_REPO}" target="_blank" rel="noopener">MeowMetrics auf GitHub öffnen</a></div>`);
}

function anOfflineBanner(entry, intEntry) {
  const anyOff = (entry && entry.offline) || (intEntry && intEntry.offline);
  if (!anyOff) return '';
  const cached = (entry && entry.offline && entry.data) ? entry : (intEntry && intEntry.offline && intEntry.data ? intEntry : null);
  if (cached) {
    const stamp = anFmtStamp(cached.data.generated_at || cached.cachedAt);
    return `<div class="an-offline-badge" role="status">${ico('clock', 15)}<span><b>Offline-Stand</b> (vom ${esc(stamp)})</span></div>`;
  }
  return `<div class="infobox an-offline-miss" role="status">Keine Server-Verbindung – für diese Filterkombination liegt noch kein Offline-Stand vor. Sobald du wieder online bist, wird die Auswertung automatisch geladen.</div>`;
}

/* ---------- Bestehende Basis-Helfer (auch für Lokalmodus & Matrix/Radar) ---------- */
const avgOf = a => a.reduce((x, y) => x + y, 0) / a.length;

function anFilterBatches() {
  const kind = S.an.kind || 'food';
  const days = S.an.days || 'all';
  const cutoff = days !== 'all' ? Date.now() - Number(days) * 864e5 : 0;
  return B.filter(b => (kind === 'all' || b.kind === kind) && (!cutoff || b.ts >= cutoff));
}

function rankLocal() {
  const cs = S.an.cat === 'all' ? CATS.map(c => c.name) : [S.an.cat];
  const m = {};
  anFilterBatches().forEach(b => cs.forEach(c => {
    if (!(c in b.cats)) return;
    const key = b.man + ' – ' + b.food;
    const x = m[key] = m[key] || { n: 0, s: 0, h: 0, food: b.food, man: b.man };
    x.n++;
    x.s += b.cats[c];
    if (V.some(v => rel(v) && (v.cat === c || v.cat === 'Unbekannt') && v.ts >= b.ts && v.ts - b.ts <= 12 * H)) x.h++;
  }));
  return Object.entries(m).map(([k, x]) => ({ k, ...x, avg: x.s / x.n })).sort((a, b) => b.avg - a.avg);
}

function statsFoodCatalog(kind) {
  const alpha = (a, b) => String(a || '').localeCompare(String(b || ''), LOCALE(), { sensitivity: 'base' });
  const map = new Map();
  const ensure = (mName, fName) => {
    if (!mName) return;
    let m = map.get(mName);
    if (!m) { m = { name: mName, foods: new Map(), fedTotal: 0 }; map.set(mName, m); }
    if (fName && !m.foods.has(fName)) m.foods.set(fName, { name: fName, count: 0 });
  };
  const kinds = kind === 'all' ? ['food', 'snack', 'drink'].filter(ft) : [kind];
  kinds.forEach(k => (CAT[k] || []).forEach(m => { ensure(m.name); (m.foods || []).forEach(f => ensure(m.name, f.name)); }));
  B.filter(b => kind === 'all' || b.kind === kind).forEach(b => {
    ensure(b.man, b.food);
    const m = map.get(b.man);
    if (m && b.food && m.foods.has(b.food)) { m.foods.get(b.food).count++; m.fedTotal++; }
  });
  return [...map.values()]
    .map(m => ({ name: m.name, fedTotal: m.fedTotal, foods: [...m.foods.values()].sort((a, b) => alpha(a.name, b.name)) }))
    .filter(m => m.foods.length)
    .sort((a, b) => alpha(a.name, b.name));
}

/* ---------- 5 Block-1-Module (Spuck- & Unverträglichkeits-Analytics) ---------- */
function vAnIntolTrend(id) {
  const rt = id.rolling_trends || {};
  const pets = rt.per_pet || [];
  const stMap = {
    spike: ['Sprung', 'bad'],
    elevated: ['Erhöht', 'ok'],
    normal: ['Normal', 'good'],
    insufficient_data: ['Wenig Daten', 'neutral'],
  };
  const topSt = pets.some(p => p.status === 'spike') ? 'spike'
    : pets.some(p => p.status === 'elevated') ? 'elevated'
    : pets.some(p => p.status === 'normal') ? 'normal' : 'insufficient_data';
  const [mLbl, mCls] = stMap[topSt];
  const meta = pets.length ? pill(mLbl, mCls) : '';

  let body = '';
  if (!pets.length) {
    body = '<p class="muted">Noch keine Tiere oder Spuck-Ereignisse für den Trendvergleich vorhanden.</p>';
  } else {
    body = pets.map(p => {
      const [lbl, cls] = stMap[p.status] || stMap.insufficient_data;
      const sumTxt = LANG === 'en' && p.summary_text_en ? p.summary_text_en : p.summary_text;
      const catObj = catByName(p.cat_name) || { name: p.cat_name };
      const allExtra = !id.filters.include_non_relevant && p.all && p.all.count_90d > p.count_90d
        ? ` · gesamt (inkl. nicht-relevant): ${p.all.count_7d}/${p.all.count_30d}/${p.all.count_90d}` : '';
      return `<div class="an-int-row">
        <div class="row between top nowrap">
          <span class="row nowrap grow">${av(catObj)}<span class="grow"><b>${esc(p.cat_name)}</b><div class="muted fine" style="margin:2px 0 0">${esc(sumTxt)}</div></span></span>
          ${pill(lbl, cls)}
        </div>
        <div class="an-trend-meta">
          <span>7 T.: <b>${p.count_7d}</b> (${nf(p.rate_7d_per_30d)}/30 T.)</span>
          <span>30 T.: <b>${p.count_30d}</b></span>
          <span>90 T.: <b>${p.count_90d}</b> (Ø ${nf(p.rate_90d_per_30d)}/30 T.)</span>
        </div>
        ${allExtra ? `<div class="muted fine" style="margin-top:3px">${esc(allExtra.slice(3))}</div>` : ''}
      </div>`;
    }).join('');
  }
  return cardInfo('Spuck-Trend (Frühwarnsystem)', 'intol_trend', body, '', 'an-intol-trend', meta);
}

function vAnIntolRisk(id) {
  const rr = id.relative_risk || {};
  const view = S.an.riskView === 'brand' ? 'brand' : 'food';
  const list = view === 'brand' ? (rr.by_brand || []) : (rr.by_food || []);
  const hits = (rr.by_food || []).filter(x => x.vomit_count > 0 && !x.low_sample);
  const weak = (rr.by_food || []).filter(x => x.vomit_count > 0 && x.low_sample);
  const meta = hits.length ? pill(`${hits.length} auffällig`, 'bad')
    : weak.length ? pill(`${weak.length} Hinweis(e), geringe Fallzahl`, 'neutral')
    : pill('Keine Auffälligkeiten', 'good');
  const minS = rr.min_samples || 5;
  const unkEx = id.summary && id.summary.unknown_vomit_excluded;

  let body = `<div class="an-sort-row">${seg([['food', 'Nach Sorte', 'bowl'], ['brand', 'Nach Marke', 'book']], view, 'anriskv')}</div>`;
  body += `<p class="muted fine" style="margin:0 0 8px">Gezählt werden nur Spuck-Ereignisse <b>desselben Tieres</b> binnen 12 h nach einer Fütterung. Das Feld zeigt „Spucken von Fütterungen“ (z. B. 1 von 10).${unkEx ? ` ${unkEx} Ereignis(se) ohne Tierzuordnung („Unbekannt“) sind ausgeblendet.` : ''}</p>`;
  if (!list.length) {
    body += '<p class="muted">Keine Fütterungen im gewählten Zeitraum für die relative Spuck-Rate.</p>';
  } else {
    body += list.slice(0, 20).map(x => {
      const cls = x.vomit_count === 0 ? 'good' : (x.low_sample ? 'neutral' : anRiskCls(x.rate_pct));
      const title = view === 'brand'
        ? `<b>${esc(x.manufacturer_name)}</b>`
        : `<b>${esc(x.food_name)}</b><div class="muted fine" style="margin:2px 0 0">${esc(x.manufacturer_name)}${id.filters && id.filters.kind === 'all' ? ' · ' + esc(KL[x.kind] || x.kind) : ''}</div>`;
      const rateBadge = x.feeding_count > 0
        ? pill(`${x.vomit_count}× Spucken von ${x.feeding_count} Fütt.`, cls)
        : pill('–', 'neutral');
      const barW = x.rate_pct != null ? Math.max(x.vomit_count ? 4 : 0, Math.min(100, x.rate_pct)) : 0;
      return `<div class="an-int-row">
        <div class="row between top">
          <div class="grow">${title}</div>
          <div class="row an-pills">${rateBadge}${x.confidence ? anConfBadge(x.confidence, x.feeding_count) : ''}${x.low_sample ? pill(`Geringe Fallzahl (< ${minS})`, 'neutral') : ''}</div>
        </div>
        ${x.rate_pct != null ? `<div class="bar"><i style="width:${barW.toFixed(1)}%;background:var(--${cls === 'neutral' ? 'ok' : cls})"></i></div>` : ''}
        <div class="muted fine" style="margin-top:4px">${x.rate_per_10_feedings != null ? `${nf(x.rate_per_10_feedings)} je 10 Fütterungen · ` : ''}${anPctDirect(x.rate_pct)}${x.vomit_count > 0 ? ` · Wilson-Untergrenze: ${anPctDirect(x.wilson_lower_pct)}` : ''}</div>
      </div>`;
    }).join('');
  }
  return cardInfo('Relative Spuck-Rate (Normalisiertes Risiko)', 'intol_risk', body, '', 'an-intol-risk', meta);
}

function vAnIntolIngredients(id) {
  const ing = id.ingredients || {};
  const items = ing.items || [];
  const minS = ing.min_samples || 5;
  const hitItems = items.filter(x => x.vomit_count > 0);
  const meta = hitItems.length ? pill(`${hitItems.length} Treffer`, 'ok') : '';

  let body = '';
  if (ing.baseline_rate_pct != null) {
    body += `<div class="infobox an-hint">Gesamt-Basisrate im Zeitraum: <b>${anPctDirect(ing.baseline_rate_pct)}</b> (${ing.total_correlated_vomits} korrelierte Ereignisse / ${ing.total_feedings} Fütterungen).</div>`;
  }
  if (!items.length) {
    body += '<p class="muted">Keine erkennbaren Zutaten- oder Protein-Tokens im gewählten Zeitraum.</p>';
  } else {
    body += items.slice(0, 18).map(x => {
      const cls = x.vomit_count === 0 ? 'good' : anRiskCls(x.vomit_rate_pct);
      const lbl = LANG === 'en' && x.label_en ? x.label_en : x.label;
      const liftPill = x.lift != null && x.vomit_count > 0 ? pill(`${nf(x.lift)}× Basis`, x.lift >= 1.5 ? 'bad' : 'neutral') : '';
      const barW = x.vomit_rate_pct != null ? Math.max(4, Math.min(100, x.vomit_rate_pct)) : 0;
      return `<div class="an-int-row">
        <div class="row between top">
          <div class="grow"><b>${esc(lbl)}</b>${x.food_examples && x.food_examples.length ? `<div class="muted fine" style="margin:2px 0 0">${esc(x.food_examples.join(', '))}</div>` : ''}</div>
          <div class="row an-pills">${pill(anPctDirect(x.vomit_rate_pct), cls)}${liftPill}${x.confidence ? anConfBadge(x.confidence, x.feeding_count) : ''}${x.low_sample ? pill(`Geringe Fallzahl (< ${minS})`, 'neutral') : ''}</div>
        </div>
        ${x.vomit_rate_pct != null ? `<div class="bar"><i style="width:${barW.toFixed(1)}%;background:var(--${cls})"></i></div>` : ''}
        <div class="muted fine" style="margin-top:4px">${x.vomit_count}× Spucken / ${x.feeding_count} Fütterungen</div>
      </div>`;
    }).join('');
  }
  if (ing.unmatched_feeding_count > 0) {
    body += `<p class="muted fine" style="margin-top:8px">${ing.unmatched_feeding_count} Fütterungen ohne zugeordnetes Protein-Schlüsselwort wurden herausgefiltert.</p>`;
  }
  return cardInfo('Zutaten- & Protein-Trigger', 'intol_ingredients', body, '', 'an-intol-ingredients', meta);
}

function vAnIntolLatency(id) {
  const lat = id.latency || {};
  const buckets = lat.buckets || [];
  const meta = lat.matched_count > 0 && lat.median_hours != null ? pill(`Median ${nf(lat.median_hours)} h`, 'ok') : '';

  let body = '';
  if (!lat.matched_count) {
    body += '<p class="muted">Keine korrelierten Spuck-Ereignisse mit vorangegangener Mahlzeit (0–12 h) im gewählten Zeitraum.</p>';
  } else {
    body += `<div class="kpis an-kpis">
      <div class="card flat"><b>${lat.matched_count}</b><span class="muted">Zugeordnet</span></div>
      <div class="card flat"><b>${lat.median_hours != null ? nf(lat.median_hours) + ' h' : '–'}</b><span class="muted">Median</span></div>
      <div class="card flat"><b>${lat.avg_hours != null ? nf(lat.avg_hours) + ' h' : '–'}</b><span class="muted">Ø Latenz</span></div>
    </div>`;
    body += buckets.map(b => {
      const c = b.key === lat.dominant_bucket && b.count > 0 ? 'bad' : 'ok';
      return `<div class="rk">
        <div class="row between"><b>${esc(b.label)}</b>${pill(`${b.count}× (${anPctDirect(b.share_pct)})`, b.count ? c : 'neutral')}</div>
        <div class="bar"><i style="width:${Math.max(b.count ? 4 : 0, Math.min(100, b.share_pct)).toFixed(1)}%;background:var(--${b.count ? c : 'line'})"></i></div>
        <div class="an-lat-hint">${esc(b.hint)}</div>
      </div>`;
    }).join('');
  }
  if (lat.negative_delta_count > 0) {
    body += `<div class="infobox" style="margin-top:10px">Datenqualitäts-Hinweis: ${lat.negative_delta_count} Spuck-Ereignis(se) hatten eine negative Zeitdifferenz zur Mahlzeit und wurden ausgeschlossen.</div>`;
  }
  if (lat.excluded_non_relevant_count > 0) {
    body += `<p class="muted fine" style="margin-top:6px">${lat.excluded_non_relevant_count} nicht-futterrelevante Spuck-Ereignisse ausgeblendet.</p>`;
  }
  return cardInfo('Latenz-Verteilung (Fütterung → Spucken)', 'intol_latency', body, '', 'an-intol-latency', meta);
}

function vAnIntolFasting(id) {
  const f = id.fasting || {};
  const thr = f.threshold_hours != null ? nf(f.threshold_hours) : '10';
  const meta = f.alert ? pill(`${f.fasting_count}× Nüchtern`, 'bad')
    : (f.fasting_count > 0 ? pill(`${f.fasting_count}/${f.total_bile_events}`, 'ok') : '');

  let body = '';
  if (!f.total_bile_events) {
    body += '<p class="muted">Keine „Galle / Schaum / Gras“-Ereignisse im gewählten Zeitraum.</p>';
  } else {
    body += `<div class="kpis an-kpis">
      <div class="card flat"><b>${f.fasting_count}</b><span class="muted">Nüchtern (≥ ${esc(thr)} h)</span></div>
      <div class="card flat"><b>${anPctDirect(f.fasting_share_pct)}</b><span class="muted">Anteil an Galle</span></div>
      <div class="card flat"><b>${f.avg_gap_hours != null ? nf(f.avg_gap_hours) + ' h' : '–'}</b><span class="muted">Ø Pause</span></div>
    </div>`;
    if (f.alert && f.hint) {
      body += `<div class="warnbox" style="margin-top:10px">${esc(f.hint)}</div>`;
    }
    const hrs = (f.typical_hours || []).map(x => `${String(x.hour).padStart(2, '0')} Uhr (${x.count}×)`);
    const wds = (f.typical_weekdays || []).map(x => `${AN_WD[x.weekday] || x.weekday} (${x.count}×)`);
    if (hrs.length || wds.length) {
      body += `<div class="muted fine" style="margin-top:8px">${hrs.length ? `Typische Uhrzeiten: <b>${esc(hrs.join(', '))}</b>` : ''}${hrs.length && wds.length ? ' · ' : ''}${wds.length ? `Wochentage: <b>${esc(wds.join(', '))}</b>` : ''}</div>`;
    }
    if (f.no_prior_feeding_count > 0) {
      body += `<p class="muted fine" style="margin-top:6px">${f.no_prior_feeding_count} Ereignis(se) ohne vorherige Hauptmahlzeit (nicht als ≥ ${esc(thr)} h gewertet).</p>`;
    }
    if (f.events && f.events.length) {
      body += `<div class="rows" style="margin-top:8px">${f.events.slice(0, 6).map(ev => {
        const badge = ev.status === 'no_prior_feeding'
          ? pill('ohne vorherige Mahlzeit', 'neutral')
          : ev.is_fasting
            ? pill(`${nf(ev.hours_since_last_feeding)} h Pause`, 'bad')
            : pill(`${nf(ev.hours_since_last_feeding)} h`, 'good');
        return `<div class="li"><span class="grow"><b>${esc(ev.cat_name)}</b><small class="muted">${esc(anFmtStamp(ev.timestamp))}</small></span>${badge}</div>`;
      }).join('')}</div>`;
    }
  }
  return cardInfo('Nüchtern-Erbrechen-Detektor (Galle & Schaum)', 'intol_fasting', body, '', 'an-intol-fasting', meta);
}

/* ---------- 6 Block-2-Module rendern ---------- */
function vAnRanking(d) {
  const sort = S.an.sort === 'harmony' ? 'harmony' : 'avg';
  const maxS = d.scale ? d.scale.max_score : NR();
  const list = [...(d.food_ranking || [])].sort((a, b) =>
    sort === 'harmony'
      ? (b.harmony_score - a.harmony_score || b.avg_norm - a.avg_norm || b.feeding_count - a.feeding_count)
      : (b.avg_norm - a.avg_norm || b.harmony_score - a.harmony_score || b.feeding_count - a.feeding_count)
  );
  const meta = list.length ? pill(`${list.length} Sorten`, 'neutral') : '';

  let body = `<div class="an-sort-row">${seg([['avg', 'Ø-Score', 'star'], ['harmony', 'Harmonie-Score', 'paw']], sort, 'ansort')}</div>`;
  if (sort === 'harmony') {
    body += `<div class="infobox an-hint"><b>So berechnet sich der Harmonie-Score (0–100):</b> 55 % Durchschnitt + 30 % schlechteste Einzelbewertung + 15 % Einigkeit − 35 % Verweigerungs-Abzug (bei Einzel-Mahlzeiten = normierter Ø-Score).</div>`;
  }
  if (!list.length) {
    body += '<p class="muted">Keine Fütterungen im gewählten Zeitraum.</p>';
  } else {
    body += list.map((x, i) => {
      const val = sort === 'harmony' ? x.harmony_score : (x.avg_norm * 100);
      const c = sort === 'harmony' ? anCls(x.harmony_score / 100) : anCls(x.avg_norm);
      const harmBadge = x.single_pet
        ? pill(`Harmonie ${Math.round(x.harmony_score)} · Einzeltier`, 'neutral')
        : pill(`Harmonie ${Math.round(x.harmony_score)}/100`, anCls(x.harmony_score / 100));
      const kindTag = d.filters && d.filters.kind === 'all' ? ` · ${KL[x.kind] || x.kind}` : '';
      return `<div class="rk an-rk">
        <div class="row between top">
          <div class="grow"><b>${i + 1}. ${esc(x.food_name)}</b><div class="muted fine" style="margin:2px 0 0">${esc(x.manufacturer_name)}${esc(kindTag)}</div></div>
          <div class="row an-pills">${pill(`Ø ${x.avg_score.toFixed(1)}/${maxS}`, anCls(x.avg_norm))}${anTrendPill(x.trend)}</div>
        </div>
        <div class="bar"><i style="width:${Math.max(4, Math.min(100, val)).toFixed(1)}%;background:var(--${c})"></i></div>
        <div class="row between an-meta">
          <span class="muted">${x.feeding_count}× bewertet${x.refusal_count ? ` · ${anPct(x.refusal_rate)} Verweig.` : ''}${ft('vomit') && x.vomit_hits ? ` · <span class="neg">${x.vomit_hits}× Spucken (12 h)</span>` : ''}</span>
          ${harmBadge}
        </div>
      </div>`;
    }).join('');
  }
  return cardInfo('Sorten-Ranking & Harmonie', 'ranking', body, '', '', meta);
}

function vAnHeatmap(d) {
  const hm = d.heatmap;
  const meta = hm && hm.total_count ? pill(`${hm.total_count}×`, 'neutral') : '';
  if (!hm || !hm.total_count) {
    return cardInfo('Tageszeit- & Wochentags-Heatmap', 'heatmap', '<p class="muted">Noch keine Fütterungen mit gültigem Zeitstempel im Zeitraum.</p>', '', '', meta);
  }
  const byKey = {};
  (hm.cells || []).forEach(c => { byKey[`${c.weekday}|${c.slot}`] = c; });
  const sel = S.an.hmCell;

  let grid = `<div class="hm-grid" role="grid" aria-label="Tageszeit- und Wochentags-Heatmap">
    <div class="hm-hd"></div>${AN_SLOTS.map(([, lbl, hrs]) => `<div class="hm-hd"><b>${lbl}</b><small>${hrs}</small></div>`).join('')}`;
  AN_WD.forEach((wdLbl, wdIdx) => {
    grid += `<div class="hm-wd">${wdLbl}</div>`;
    AN_SLOTS.forEach(([sid, slbl]) => {
      const cell = byKey[`${wdIdx}|${sid}`] || { count: 0 };
      const key = `${wdIdx}|${sid}`;
      const cls = cell.count === 0 ? 'hm-empty' : `hm-${anCls(cell.avg_norm)}${cell.low_sample ? ' hm-low' : ''}`;
      const active = sel === key ? ' on' : '';
      const label = cell.count === 0
        ? `${wdLbl} ${slbl}: keine Einträge`
        : `${wdLbl} ${slbl}: Ø ${cell.avg_score.toFixed(1)}, ${cell.count} Einträge, Verweigerung ${anPct(cell.refusal_rate)}`;
      grid += `<button type="button" class="hm-cell ${cls}${active}" data-a="hmcell" data-v="${key}" aria-label="${esc(label)}">
        <b>${cell.count ? cell.avg_score.toFixed(1) : '–'}</b>
        <small>${cell.count ? cell.count + '×' + (cell.low_sample ? ' ·' : '') : ''}</small>
      </button>`;
    });
  });
  grid += '</div>';

  let detail = '';
  if (sel && byKey[sel]) {
    const c = byKey[sel];
    const [wIdx, sid] = sel.split('|');
    const slotInfo = AN_SLOTS.find(x => x[0] === sid) || ['', sid, ''];
    if (c.count === 0) {
      detail = `<div class="infobox an-hm-det"><b>${AN_WD[+wIdx]}, ${slotInfo[1]} (${slotInfo[2]} Uhr):</b> Keine Einträge.</div>`;
    } else {
      detail = `<div class="infobox an-hm-det"><b>${AN_WD[+wIdx]}, ${slotInfo[1]} (${slotInfo[2]} Uhr):</b> ${c.count} Einträge · Ø ${c.avg_score.toFixed(2)} (${anPct(c.avg_norm)}) · Verweigerung ${anPct(c.refusal_rate)}${c.low_sample ? ' · <i>Geringe Fallzahl (&lt; 3)</i>' : ''}</div>`;
    }
  } else {
    detail = '<p class="muted fine">Tippe auf eine Zelle für Details. Gestrichelte Zellen mit „·“ haben weniger als 3 Einträge.</p>';
  }
  return cardInfo('Tageszeit- & Wochentags-Heatmap', 'heatmap', grid + detail, '', '', meta);
}

function vAnFatigue(d) {
  const f = d.fatigue;
  if (!f || !f.sample_size) {
    return cardInfo('Ermüdungseffekt / Abwechslung', 'fatigue', '<p class="muted">Noch keine Fütterungen im Zeitraum.</p>');
  }
  const maxS = d.scale ? d.scale.max_score : NR();
  let body = '';
  let meta = '';
  if (f.insufficient_data) {
    body += `<div class="infobox">Noch zu wenig direkte Wiederholungen für eine belastbare Auswertung (${f.repeat_sample_size} Folgemahlzeiten von ${f.sample_size} gesamt; mind. ${f.min_sample} Erst- und ${f.min_sample} Folgemahlzeiten nötig).</div>`;
    meta = pill('wenig Daten', 'neutral');
  } else {
    const dn = f.fatigue_delta_norm || 0;
    const ds = f.fatigue_delta || 0;
    const sign = ds > 0 ? '+' : '';
    const verdict = dn <= -0.05 ? ['Abwechslung lohnt sich', 'bad'] : dn >= 0.05 ? ['Wiederholung kommt gut an', 'good'] : ['Kaum Ermüdungseffekt', 'ok'];
    meta = pill(`${sign}${ds.toFixed(2)}`, verdict[1]);
    body += `<div class="row between an-fat-head">
      <div><b class="big">${sign}${ds.toFixed(2)} Punkte</b><div class="muted fine" style="margin:2px 0 0">Wiederholung (2+×) vs. frisch (1×) · ${f.sample_size} Einträge</div></div>
      ${pill(verdict[0], verdict[1])}
    </div>`;
  }

  if (f.by_streak && f.by_streak.length) {
    body += `<div class="an-streaks">${f.by_streak.map(s => {
      const c = anCls(s.avg_norm);
      return `<div class="rk">
        <div class="row between"><span><b>${esc(s.streak)}× in Folge</b> <span class="muted">(${s.count}×${s.low_sample ? ', wenig Daten' : ''})</span></span>${pill(`Ø ${s.avg_score.toFixed(2)}/${maxS}`, c)}</div>
        <div class="bar"><i style="width:${Math.max(4, s.avg_norm * 100).toFixed(1)}%;background:var(--${c})"></i></div>
      </div>`;
    }).join('')}</div>`;
  }
  if (f.by_brand && !f.by_brand.insufficient_data && f.by_brand.fatigue_delta != null) {
    const bs = f.by_brand.fatigue_delta;
    body += `<p class="muted fine">Marken-Wiederholung: ${bs > 0 ? '+' : ''}${bs.toFixed(2)} Punkte (${f.by_brand.repeat_sample_size} Folgemahlzeiten derselben Marke).</p>`;
  }
  return cardInfo('Ermüdungseffekt / Abwechslung', 'fatigue', body, '', '', meta);
}

function vAnBrands(d) {
  const list = d.brands || [];
  const maxS = d.scale ? d.scale.max_score : NR();
  const consLabel = { high: ['sehr konstant', 'good'], medium: ['mittel', 'ok'], low: ['schwankend', 'bad'], insufficient: ['wenig Daten', 'neutral'] };
  const meta = list.length ? pill(`${list.length} Marken`, 'neutral') : '';
  const body = !list.length
    ? '<p class="muted">Noch keine Marken-Daten im gewählten Zeitraum.</p>'
    : list.map(b => {
      const [clbl, ccls] = consLabel[b.consistency] || consLabel.insufficient;
      return `<div class="rk an-brand">
        <div class="row between top">
          <div class="grow"><b>${esc(b.manufacturer_name)}</b><div class="muted fine" style="margin:2px 0 0">${b.food_count} ${b.food_count === 1 ? 'Sorte' : 'Sorten'} · ${b.feeding_count}× bewertet</div></div>
          <div class="row an-pills">${pill(`Ø ${b.avg_score.toFixed(1)}/${maxS}`, anCls(b.avg_norm))}${pill(clbl, ccls)}</div>
        </div>
        <div class="bar"><i style="width:${Math.max(4, b.avg_norm * 100).toFixed(1)}%;background:var(--${anCls(b.avg_norm)})"></i></div>
        <div class="muted fine" style="margin-top:4px">Streuung ±${b.std_dev_score.toFixed(2)} · Verweigerung ${anPct(b.refusal_rate)}${ft('vomit') && b.vomit_hits ? ` · <span class="neg">${b.vomit_hits}× Spucken (12 h)</span>` : ''}</div>
      </div>`;
    }).join('');
  return cardInfo('Hersteller- & Marken-Benchmark', 'brands', body, '', 'an-brands', meta);
}

function vAnRotation(d) {
  const rot = d.rotation;
  if (!rot) return '';
  const maxS = d.scale ? d.scale.max_score : NR();
  const vi = rot.variety_index;
  const cov = rot.coverage_ratio != null ? `${rot.catalog_foods_used}/${rot.total_catalog_foods}` : '–';
  const covPct = rot.coverage_ratio != null ? anPct(rot.coverage_ratio) : '–';
  const meta = vi != null ? pill(`Index ${Math.round(vi)}`, 'neutral') : '';

  let body = `<div class="kpis an-kpis">
    <div class="card flat"><b>${vi != null ? Math.round(vi) : '–'}</b><span class="muted">Abwechslungs-Index</span></div>
    <div class="card flat"><b>${esc(cov)}</b><span class="muted">Katalog (${esc(covPct)})</span></div>
    <div class="card flat"><b>${rot.unique_foods_used}</b><span class="muted">Genutzte Sorten</span></div>
  </div>`;

  const ov = (rot.overdue_foods || []).slice(0, 8);
  if (ov.length) {
    body += `<div class="lbl" style="margin-top:12px">Überfällige Sorten (≥ ${rot.overdue_days} Tage nicht gefüttert)</div>
      <div class="rows">${ov.map(x => `<div class="li">
        <span class="grow">
          <b>${esc(x.food_name)}</b> <span class="muted">· ${esc(x.manufacturer_name)}</span>
          <small class="muted">vor ${x.days_since_last_fed} Tagen · zuletzt ${x.last_rating.toFixed(1)}/${maxS}${ft('vomit') && x.vomit_hits ? ` · <span class="neg">${x.vomit_hits}× Spucken</span>` : ''}</small>
        </span>
        ${pill(`Ø ${x.avg_score.toFixed(1)}`, anCls(x.avg_norm))}
      </div>`).join('')}</div>`;
  } else {
    body += `<p class="muted fine">Aktuell keine überfälligen Sorten (Schwelle: ${rot.overdue_days} Tage).</p>`;
  }
  return cardInfo('Rotations-Compliance & Abwechslung', 'rotation', body, '', '', meta);
}

/* ---------- Sorten-Detailansicht (Modus "Futter") ---------- */
function vStatsFood(behaviorEntry) {
  const kind = S.an.kind;
  const ms = statsFoodCatalog(kind);
  const lblMan = 'Hersteller';
  const lblFood = kind === 'snack' ? 'Snack' : kind === 'drink' ? 'Getränk' : 'Sorte';
  if (!ms.length) return card('', empty('bowl', 'Noch keine Sorten', 'Lege im Katalog zuerst Hersteller und Sorten an.', ''));

  let m = ms.find(x => x.name === S.an.man);
  if (!m) { m = ms.find(x => x.fedTotal > 0) || ms[0]; S.an.man = m.name; }
  let f = m.foods.find(x => x.name === S.an.food);
  if (!f) { f = m.foods.find(x => x.count > 0) || m.foods[0]; S.an.food = f.name; }

  let o = card('Auswahl',
    field(lblMan, `<select data-b="an.man" data-ch="anman">${ms.map(x => `<option value="${esc(x.name)}" ${x.name === m.name ? 'selected' : ''}>${esc(x.name)}${x.fedTotal ? ` (${x.fedTotal}×)` : ''}</option>`).join('')}</select>`) +
    field(lblFood, `<select data-b="an.food" data-ch="anfood">${m.foods.map(x => `<option value="${esc(x.name)}" ${x.name === f.name ? 'selected' : ''}>${esc(x.name)}${x.count ? ` (${x.count}×)` : ''}</option>`).join('')}</select>`));

  const batches = anFilterBatches().filter(b => b.man === m.name && b.food === f.name);
  const histNames = new Set();
  batches.forEach(b => Object.keys(b.cats).forEach(n => histNames.add(n)));
  const petNames = [...new Set([...CATS.map(c => c.name), ...(HD ? [] : [...histNames])])];

  const vomitHitsByCat = {};
  let totalVomitHits = 0;
  if (ft('vomit')) {
    V.filter(rel).forEach(v => {
      const matched = lk(v).some(b => (kind === 'all' || b.kind === kind) && b.man === m.name && b.food === f.name);
      if (!matched) return;
      totalVomitHits++;
      if (v.cat === 'Unbekannt') {
        petNames.forEach(n => { if (batches.some(b => n in b.cats && b.ts <= v.ts && v.ts - b.ts <= 12 * H)) vomitHitsByCat[n] = (vomitHitsByCat[n] || 0) + 1; });
      } else {
        vomitHitsByCat[v.cat] = (vomitHitsByCat[v.cat] || 0) + 1;
      }
    });
  }

  const allRatings = [];
  const perPet = petNames.map(name => {
    const vals = [];
    batches.forEach(b => { if (name in b.cats) { vals.push(b.cats[name]); allRatings.push(b.cats[name]); } });
    const avg = vals.length ? avgOf(vals) : null;
    return { name, cat: catByName(name), n: vals.length, avg, vomit: vomitHitsByCat[name] || 0 };
  }).sort((a, b) => {
    if (a.n && !b.n) return -1;
    if (!a.n && b.n) return 1;
    if (a.n && b.n && b.avg !== a.avg) return b.avg - a.avg;
    return a.name.localeCompare(b.name, LOCALE(), { sensitivity: 'base' });
  });

  const overallAvg = allRatings.length ? avgOf(allRatings) : null;
  const triedCount = perPet.filter(x => x.n > 0).length;
  const bRank = ((behaviorEntry && behaviorEntry.data && behaviorEntry.data.food_ranking) || [])
    .find(x => x.manufacturer_name === m.name && x.food_name === f.name);

  o += `<div class="kpis">
    <div class="card"><b>${overallAvg != null ? overallAvg.toFixed(1) : '–'}</b><span class="muted">Ø von ${NR()}</span></div>
    <div class="card"><b>${batches.length}</b><span class="muted">Fütterungen</span></div>
    <div class="card"><b>${triedCount}/${perPet.length}</b><span class="muted">Tiere</span></div>
    ${bRank ? `<div class="card"><b>${Math.round(bRank.harmony_score)}</b><span class="muted">Harmonie</span></div>` : ''}
    ${ft('vomit') ? `<div class="card"><b>${totalVomitHits}</b><span class="muted">Spucken (12 h)</span></div>` : ''}
  </div>`;

  const trendLine = bRank ? `<div class="row between" style="margin-bottom:10px"><span class="muted">Geschmacks-Trend</span>${anTrendPill(bRank.trend)}</div>` : '';
  const body = trendLine + (perPet.length ? perPet.map(x => {
    if (!x.n) {
      return `<div class="rk"><div class="row between nowrap"><span class="row nowrap">${av(x.cat || { name: x.name })}<b>${esc(x.name)}</b></span>${pill('Noch nicht gefüttert', 'neutral')}</div></div>`;
    }
    const c = x.avg >= NR() * 0.83 ? 'good' : x.avg >= NR() * 0.6 ? 'ok' : 'bad';
    const rInfo = rl(Math.round(x.avg));
    return `<div class="rk">
      <div class="row between nowrap"><span class="row nowrap">${av(x.cat || { name: x.name })}<b>${esc(x.name)}</b></span>${pill((rInfo.emoji ? rInfo.emoji + ' ' : '') + 'Ø ' + x.avg.toFixed(1) + ' · ' + esc(rInfo.label), c)}</div>
      <div class="bar"><i style="width:${(x.avg / NR() * 100).toFixed(1)}%;background:var(--${c})"></i></div>
      <span class="muted">${x.n}× gefüttert${ft('vomit') && x.vomit ? ` · <span class="neg">${x.vomit}× Spucken binnen 12 h</span>` : ''}</span>
    </div>`;
  }).join('') : '<p class="muted">Noch keine Tiere angelegt.</p>');

  o += cardInfo(`Akzeptanz: ${esc(m.name)} – ${esc(f.name)}`, 'fooddetail', body, '', '', '', false);
  return o;
}

/* ---------- Bestehende Matrix & Radar (getrennt von Relativer Spuck-Rate, beide minimierbar) ---------- */
function vAnMatrixAndRadar() {
  let o = '';
  if (ft('an_matrix')) {
    const filteredB = anFilterBatches();
    const mx = {}, pair = new Set(), cs = CATS.map(c => c.name);
    filteredB.forEach(b => Object.entries(b.cats).forEach(([c, r]) => { const m = mx[b.food] = mx[b.food] || {}; (m[c] = m[c] || []).push(r); }));
    V.filter(rel).forEach(v => lk(v).forEach(b => {
      if (S.an.kind !== 'all' && b.kind !== S.an.kind) return;
      Object.keys(b.cats).forEach(c => { if (v.cat === c || v.cat === 'Unbekannt') pair.add(b.food + '|' + c); });
    }));
    const rows = Object.entries(mx).sort((x, y) => avgOf(Object.values(y[1]).flat()) - avgOf(Object.values(x[1]).flat()));
    o += cardInfo('Akzeptanz-Matrix (Wer frisst was?)', 'matrix',
      `<p class="muted">Durchschnittliche Bewertung pro Tier. Markiert = futterrelevantes Spucken binnen 12 h.</p>${rows.length ? `<div class="scrollx"><table class="tbl"><thead><tr><th>Sorte</th>${cs.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(([k, m]) => `<tr><td><b>${esc(k)}</b></td>${cs.map(c => m[c] ? `<td>${pill('Ø ' + avgOf(m[c]).toFixed(1) + ' (' + m[c].length + '×)' + (pair.has(k + '|' + c) ? ' !' : ''), 'r' + rc(Math.round(avgOf(m[c]))))}</td>` : '<td class="muted">–</td>').join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="muted">Noch keine Daten.</p>'}`,
      '', '', rows.length ? pill(`${rows.length} Sorten`, 'neutral') : '');
  }

  if (ft('vomit') && ft('an_radar')) {
    const tc = {};
    const days = S.an.days || 'all';
    const cutoff = days !== 'all' ? Date.now() - Number(days) * 864e5 : 0;
    V.filter(v => rel(v) && (!cutoff || v.ts >= cutoff) && (S.an.cat === 'all' || v.cat === S.an.cat || v.cat === 'Unbekannt')).forEach(v =>
      new Set(lk(v).filter(b => (S.an.kind === 'all' || b.kind === S.an.kind) && (S.an.cat === 'all' || S.an.cat in b.cats)).map(b => b.food)).forEach(f => { tc[f] = (tc[f] || 0) + 1; })
    );
    const tr = Object.entries(tc).sort((x, y) => y[1] - x[1]);
    o += cardInfo('Unverträglichkeits-Radar', 'radar',
      `<p class="muted">Was lag in den 12 h vor futterrelevantem Spucken im Napf? Haarballen und Galle/Gras werden herausgefiltert.</p>${tr.length ? tr.map(([k, n]) => `<div class="warnbox row between"><span>${esc(k)}</span><b>${n}× vor Spucken gefüttert</b></div>`).join('') : '<p class="muted">Bisher wurde keine Sorte vor futterrelevantem Spucken gefunden.</p>'}`,
      '', '', tr.length ? pill(`${tr.length} Sorten`, 'bad') : '');
  }
  return o;
}

/* ---------- Neue minimierbare Karten: Red-Flags, Datenqualität & Event-Overlays ---------- */
function vAnRedFlags(sig) {
  const rf = (sig && sig.red_flags) || { has_red_flags: false, count: 0, alerts: [] };
  const sm = (sig && sig.stool_metrics) || [];
  const en = LANG === 'en';
  const hasDanger = rf.has_red_flags && rf.alerts.some(a => a.severity !== 'notice');
  const meta = !rf.has_red_flags
    ? pill('Unauffällig', 'good')
    : (hasDanger ? pill(`${rf.count} Warnsignal${rf.count === 1 ? '' : 'e'}`, 'bad') : pill(`${rf.count} Hinweis${rf.count === 1 ? '' : 'e'}`, 'warn'));

  let body = '';
  if (rf.has_red_flags) {
    body += hasDanger
      ? `<div class="warnbox" style="margin-bottom:10px"><b>Bitte tierärztliche Abklärung erwägen</b></div>`
      : `<div class="warnbox is-notice" style="margin-bottom:10px"><b>Fütterungs-Hinweis</b></div>`;
    body += `<div class="rows">${rf.alerts.map(a => {
      const bLbl = a.severity === 'high' ? 'Dringend' : a.severity === 'notice' ? 'Hinweis' : 'Prüfen';
      const bCls = a.severity === 'high' ? 'bad' : a.severity === 'notice' ? 'warn' : 'ok';
      return `<div class="li"><span class="grow"><b>${esc(en ? a.title_en : a.title_de)}</b><small class="muted">${esc(en ? a.detail_en : a.detail_de)}</small></span>${pill(bLbl, bCls)}</div>`;
    }).join('')}</div>`;
  } else {
    body += '<p class="muted">Aktuell wurden keine Red-Flag-Warnsignale ausgelöst.</p>';
  }

  if (sm.length && ft('stool')) {
    body += `<div class="lbl" style="margin-top:12px">Kot-Abstand pro Tier</div><div class="rows">${sm.map(x => {
      const hrs = x.hours_since_last_stool;
      const badge = hrs == null ? pill('Noch kein Eintrag', 'neutral')
        : pill(`vor ${nf(hrs)} h`, hrs > 48 && x.stool_log_active ? 'bad' : 'good');
      return `<div class="li"><span class="grow"><b>${esc(x.cat_name)}</b><small class="muted">7 T.: ${x.count_7d} · 30 T.: ${x.count_30d}${x.stool_log_active ? ' · Kot-Log aktiv' : ''}</small></span>${badge}</div>`;
    }).join('')}</div>`;
  }
  body += `<p class="muted fine" style="margin-top:8px">${esc(en ? (rf.disclaimer_en || AN_DISCLAIMER) : (rf.disclaimer_de || AN_DISCLAIMER))}</p>`;
  return cardInfo('Red-Flag-Checkliste & Kot-Abstand', 'redflags', body, '', 'an-redflags', meta);
}

function vAnDataQuality(id, sig) {
  const dq = (id && id.data_quality) || (sig && sig.data_quality);
  if (!dq) return '';
  const meta = anConfBadge(dq.overall_confidence, dq.total_feedings || 0);
  const en = LANG === 'en';
  let body = `<div class="kpis an-kpis">
    <div class="card flat"><b>${dq.total_feedings || 0}</b><span class="muted">Fütterungen</span></div>
    <div class="card flat"><b>${anPctDirect(dq.unknown_cat_share_pct)}</b><span class="muted">Ohne Tier („Unbekannt“)</span></div>
    <div class="card flat"><b>${(dq.invalid_timestamp_count || 0) + (dq.negative_delta_count || 0)}</b><span class="muted">Zeitstempel-Hinweise</span></div>
  </div>`;
  if (dq.flags && dq.flags.length) {
    body += `<div class="rows" style="margin-top:10px">${dq.flags.map(fl => `<div class="li"><span class="grow">${esc(en ? fl.message_en : fl.message_de)}</span>${pill(fl.severity === 'warn' ? 'Prüfen' : 'Info', fl.severity === 'warn' ? 'ok' : 'neutral')}</div>`).join('')}</div>`;
  } else {
    body += '<p class="muted fine" style="margin-top:8px">Keine Datenqualitäts-Auffälligkeiten im gewählten Zeitraum.</p>';
  }
  return cardInfo('Datenqualitäts- & Konfidenz-Ampel', 'quality', body, '', 'an-quality', meta);
}

function vAnEventOverlays(sig) {
  const list = (sig && sig.events) || [];
  const meta = list.length ? pill(`${list.length} Ereignisse`, 'neutral') : '';
  let body = `<div class="row between" style="margin-bottom:8px"><span class="muted fine">Kontext-Ereignisse inkl. Impfungen &amp; Behandlungen im Zeitraum</span>${ft('events') ? `<button type="button" class="chip sm" data-a="m_event">${ico('plus', 13)} Ereignis</button>` : ''}</div>`;
  if (!list.length) {
    body += '<p class="muted">Noch keine Kontext-Ereignisse im gewählten Zeitraum.</p>';
  } else {
    body += `<div class="rows">${list.slice(0, 15).map(ev => {
      const lbl = typeof evTypeLabel === 'function' ? evTypeLabel(ev.event_type) : ev.event_type;
      const who = ev.is_household ? 'Alle Tiere' : (ev.animal_name || 'Tier');
      return `<div class="li"><span class="grow"><b>${esc(ev.title)}</b><small class="muted">${esc(who)} · ${esc(anFmtStamp(ev.timestamp))}${ev.notes ? ' · ' + esc(ev.notes) : ''}</small></span>${pill(esc(lbl), ev.readonly ? 'neutral' : 'ok')}</div>`;
    }).join('')}</div>`;
  }
  return cardInfo('Event-Overlays im Zeitstrahl', 'events', body, '', 'an-events', meta);
}

/* ---------- Hauptansicht Auswertung ---------- */
const AN_ALL_KEYS = ['redflags', 'quality', 'events', 'intol_trend', 'intol_risk', 'intol_ingredients', 'intol_latency', 'intol_fasting', 'ranking', 'heatmap', 'fatigue', 'brands', 'rotation', 'matrix', 'radar'];

function vStats() {
  const baseKs = ['food', 'snack', 'drink'].filter(ft);
  const ks = baseKs.length > 1 ? [...baseKs, 'all'] : baseKs;
  if (ks.length && !ks.includes(S.an.kind)) S.an.kind = ks[0];
  const mode = S.an.mode === 'food' ? 'food' : 'pet';
  const KN = { food: 'Futter', snack: 'Snacks', drink: 'Getränke', all: 'Alle' };
  const intolOn = anAnyIntolOn();
  const behOn = anAnyBehOn();

  let o = seg([['pet', 'Tier', 'paw'], ['food', 'Sorte', 'bowl']], mode, 'anm');
  o += `<div class="filters an-filters">
    <div class="chips scroll">${ks.map(k => chip('ank', k, S.an.kind === k, KN[k])).join('')}</div>
    <div class="chips scroll">${AN_DAYS.map(([v, l]) => chip('andays', v, (S.an.days || '30') === v, l)).join('')}</div>
    ${mode === 'pet' ? `<div class="chips scroll">${chip('anc', 'all', S.an.cat === 'all', 'Alle Tiere')}${CATS.map(c => achip(c.name, S.an.cat === 'all' || S.an.cat === c.name, 'anc')).join('')}</div>` : ''}
    ${mode === 'pet' && intolOn && !BACKEND.local ? `<div class="an-inr-row">${sw('an.incNonRel', 'Auch nicht-futterrelevante Spuck-Typen einbeziehen', true)}${sw('an.incUnknown', 'Ereignisse ohne Tierzuordnung („Unbekannt“) einbeziehen', true)}</div>` : ''}
    ${HD ? '<p class="muted fine" style="margin:2px 0 0">Gelöschte Tiere sind ausgeblendet (einstellbar im Verlauf).</p>' : ''}
  </div>`;

  const opts = anCurrentOpts();
  const entry = anGet(opts);
  const intEntry = mode === 'pet' && intolOn ? anIntGet(opts) : null;
  const sigEntry = mode === 'pet' && (ft('an_redflags') || ft('an_quality') || ft('an_events')) ? anSigGet(opts) : null;

  if (entry && entry.localOnly) {
    if (intolOn || behOn) o += anLocalOnlyCard();
  } else {
    o += anOfflineBanner(entry, intEntry);
  }

  if (mode === 'food') return o + vStatsFood(entry);

  const anyOpen = AN_ALL_KEYS.some(k => anIsOpen(k));
  const toggleAllBtn = `<button type="button" class="chip sm" data-a="ancollall" data-v="${anyOpen ? 'close' : 'open'}">${anyOpen ? 'Alle zuklappen' : 'Alle aufklappen'}</button>`;
  let togglePlaced = false;
  const secHead = title => {
    const btn = togglePlaced ? '' : toggleAllBtn;
    togglePlaced = true;
    return `<div class="an-sec-head"><h3>${title}</h3>${btn}</div>`;
  };

  if (entry && entry.data) {
    const d = entry.data;
    const sum = d.summary || {};
    const maxS = d.scale ? d.scale.max_score : NR();
    const overallTrend = d.trends && d.trends.overall;
    const trendVal = overallTrend && overallTrend.symbol
      ? `${overallTrend.symbol}${overallTrend.delta_score != null && overallTrend.direction !== 'stable' ? ' ' + (overallTrend.delta_score > 0 ? '+' : '') + overallTrend.delta_score.toFixed(1) : ''}`
      : (overallTrend && overallTrend.direction === 'new' ? 'Neu' : '–');

    o += `<div class="kpis an-kpis-main">
      <div class="card"><b>${sum.feeding_count || 0}</b><span class="muted">Bewertungen</span></div>
      <div class="card"><b>${sum.avg_score != null ? sum.avg_score.toFixed(1) : '–'}</b><span class="muted">Ø von ${maxS}</span></div>
      <div class="card"><b>${d.harmony && d.harmony.overall_score != null ? Math.round(d.harmony.overall_score) : '–'}</b><span class="muted">Harmonie</span></div>
      <div class="card"><div class="row between nowrap" style="justify-content:center;gap:4px"><b>${esc(trendVal)}</b>${anInfoBtn('trend', 'Geschmacks-Trend')}</div><span class="muted">Trend (${d.trends ? d.trends.window_days : 30} T.)</span></div>
    </div>`;

    if (intolOn || ft('an_redflags') || ft('an_quality') || ft('an_events')) {
      o += secHead('Spuck- &amp; Unverträglichkeits-Analytics');
      if (sigEntry && sigEntry.data) {
        if (ft('an_redflags')) o += vAnRedFlags(sigEntry.data);
        if (ft('an_quality')) o += vAnDataQuality(intEntry && intEntry.data, sigEntry.data);
        if (ft('an_events')) o += vAnEventOverlays(sigEntry.data);
      }
      if (intolOn && intEntry && intEntry.data) {
        const id = intEntry.data;
        if (ft('an_intol_trend')) o += vAnIntolTrend(id);
        if (ft('an_intol_risk')) o += vAnIntolRisk(id);
        if (ft('an_intol_ingredients')) o += vAnIntolIngredients(id);
        if (ft('an_intol_latency')) o += vAnIntolLatency(id);
        if (ft('an_intol_fasting')) o += vAnIntolFasting(id);
        o += `<p class="an-disc">${esc(id.disclaimer || AN_DISCLAIMER)}</p>`;
      } else if (intolOn && intEntry && intEntry.loading) {
        o += card('Spuck- & Unverträglichkeits-Analytics', '<p class="muted">Spuck-Auswertung wird geladen …</p>');
      }
    }

    if (behOn) {
      o += secHead('Verhaltens- &amp; Akzeptanz-Analytics');
      if (ft('an_ranking')) o += vAnRanking(d);
      if (ft('an_heatmap')) o += vAnHeatmap(d);
      if (ft('an_fatigue')) o += vAnFatigue(d);
      if (ft('an_brands')) o += vAnBrands(d);
      if (ft('an_rotation')) o += vAnRotation(d);
    }
  } else if (entry && entry.loading && !entry.localOnly) {
    o += card('Verhaltens-Analytics', '<p class="muted">Auswertung wird geladen …</p>');
  } else {
    // Basis-Auswertung (Lokalmodus oder offline ohne gecachten Stand)
    const Q = rankLocal(), n = Q.reduce((a, x) => a + x.n, 0), avg = n ? Q.reduce((a, x) => a + x.s, 0) / n : 0;
    o += `<div class="kpis"><div class="card"><b>${n}</b><span class="muted">Mahlzeiten</span></div><div class="card"><b>${avg.toFixed(1)}</b><span class="muted">Ø von ${NR()}</span></div>${ft('vomit') ? `<div class="card"><b>${V.filter(rel).length}/${V.length}</b><span class="muted">Futter-Spucken</span></div>` : ''}</div>`;
    if (ft('an_ranking') || ft('an_matrix') || (ft('vomit') && ft('an_radar'))) {
      o += secHead('Basis-Auswertung');
    }
    if (ft('an_ranking')) {
      o += cardInfo('Ranking der Sorten', 'ranking', Q.map((x, i) => {
        const c = x.avg >= NR() * 0.83 ? 'good' : x.avg >= NR() * 0.6 ? 'ok' : 'bad';
        return `<div class="rk"><div class="row between"><b>${i + 1}. ${esc(x.k)}</b>${pill('Ø ' + x.avg.toFixed(1), c)}</div><div class="bar"><i style="width:${x.avg / NR() * 100}%;background:var(--${c})"></i></div><span class="muted">${x.n}× gefüttert${x.h ? ` · <span class="neg">${x.h}× Spucken binnen 12 h</span>` : ''}</span></div>`;
      }).join('') || '<p class="muted">Keine Daten.</p>', '', '', Q.length ? pill(`${Q.length} Sorten`, 'neutral') : '');
    }
  }

  const mr = vAnMatrixAndRadar();
  if (mr && !togglePlaced) o += secHead('Basis-Auswertung');
  o += mr;
  return o;
}

/* ---------- Aktionen ---------- */
A.anm = d => { S.an.mode = d.v; };
A.ank = d => { S.an.kind = d.v; S.an.man = ''; S.an.food = ''; S.an.hmCell = null; };
A.anc = d => { S.an.cat = d.v; S.an.hmCell = null; };
A.andays = d => { S.an.days = d.v; S.an.hmCell = null; };
A.ansort = d => { S.an.sort = d.v; };
A.anriskv = d => { S.an.riskView = d.v; };
A.ancoll = d => { S.an.open = S.an.open || {}; S.an.open[d.k] = !S.an.open[d.k]; };
A.ancollall = d => {
  const on = d.v === 'open';
  S.an.open = {};
  if (on) AN_ALL_KEYS.forEach(k => { S.an.open[k] = true; });
};
A.anman = v => { S.an.man = v; S.an.food = ''; };
A.anfood = () => {};
A.hmcell = d => { S.an.hmCell = S.an.hmCell === d.v ? null : d.v; };
A.aninfo = d => {
  const info = AN_INFO[d.k];
  if (!info) return false;
  showInfo(info.title, info.lines, info.formula || '');
  return false;
};
A.anbrands = d => {
  S.tab = 'hist';
  S.hist = 'stats';
  S.an.mode = 'pet';
  S.an.open = { ...(S.an.open || {}), brands: true };
  if (d && d.kind) S.an.kind = d.kind;
  S.more = '';
  setTimeout(() => {
    const el = $('#an-brands');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 120);
};
