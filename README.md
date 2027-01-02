# Universitätsklinikum Fichtenried

Kleiner Full-Stack-MVP für Bewerbungen, Klinikbetrieb und Personalverwaltung im FiveM-Rollenspiel.

## Starten

Voraussetzung: Node.js 20 oder neuer. Im Projektordner:

```powershell
npm start
```

Danach `http://127.0.0.1:3000` öffnen. Über „Mitarbeiterbereich“ richtest du beim ersten Aufruf das Administrationskonto ein. Lege anschließend unter „Benutzer“ Klinikzugänge an und verknüpfe diese mit den Personalakten.

Wenn Neon eingerichtet ist, lädt `npm start` die ignorierte `.env.local` (bzw. `.env`) vor dem Serverstart. Die Dateien werden nicht ins Git-Repository oder Vercel-Deployment aufgenommen.

## Öffentliches Klinikportal

Die Startseite stellt das Klinikum, die hauseigene Luftrettung und den Rettungsdienst vor und ist ohne Anmeldung zugänglich. Für neue Bewerbungen und Anliegen (Beschwerden, allgemeine Anträge, psychologische Gutachten und Sonstiges) ist ein öffentliches Konto mit Benutzername und Passwort erforderlich, aber keine E-Mail-Adresse. Darüber sind Vorgänge und Nachrichten auch nach erneutem Anmelden auf anderen Geräten verfügbar. Öffentliche Konten berechtigen nicht zum Mitarbeiterbereich.

Die Personalverwaltung bearbeitet Bewerbungen, aktualisiert deren Status, plant Gesprächstermine und antwortet direkt. Anträge erscheinen getrennt davon im Mitarbeiterbereich und sind dort nur für aktive ärztliche Mitarbeitende mit der Fachrichtung „Psychologie und Psychiatrie“ sowie für die Administration sichtbar. Zugangstoken werden serverseitig nur als Hash gespeichert.

Unter „Bewerbungen“ kann die Personalverwaltung festlegen, für welche Bereiche neue Bewerbungen möglich sind. Anfangs sind alle bisherigen Bereiche geöffnet; auch alle Bereiche können geschlossen werden. Bereits eingegangene Bewerbungen und Anträge bleiben davon unberührt.

Im Nachrichtenbereich eines Antrags können Antragstellende und der zuständige Fachdienst Dokumente senden und herunterladen, auch ohne zusätzliche Nachricht. Unterstützt werden PDF, PNG und JPEG bis 512 KB pro Datei; pro Antrag sind höchstens 20 Dateien und insgesamt 5 MB möglich. Die Dateien werden wie die übrigen Portal-Daten lokal bzw. in Neon gespeichert. Sie sind nur mit dem jeweiligen Vorgangszugang oder einer passenden Mitarbeiterberechtigung abrufbar. Bitte keine echten medizinischen oder besonders sensiblen Daten hochladen.

Im persönlichen Bereich kann zwischen den Vorgängen des öffentlichen Kontos gewechselt werden. Bereits vorhandene browsergebundene Zugänge bleiben davon getrennt im bisherigen Browser nutzbar und werden nicht automatisch übernommen; sie gehen beim Löschen der Browserdaten verloren.

Die Klinikleitung bzw. Administration kann unter „Bewerbungen“ ein vergessenes Passwort eines öffentlichen Kontos zurücksetzen. Die Identität muss vorher unabhängig geprüft und das vorläufige Passwort über einen sicheren Kanal übermittelt werden; das Portal selbst kann die Identität nicht überprüfen. Alle bisherigen Sitzungen dieses Kontos werden beendet und das vorläufige Passwort muss nach der Anmeldung geändert werden.

In den Listen und Details von Bewerbungen und Anträgen steht dieselbe achtstellige Vorgangs-ID wie in der Discord-Benachrichtigung. Beide Listen lassen sich nach dieser Kurz-ID oder der vollständigen Vorgangs-ID durchsuchen; bei gleichen Kurz-IDs erscheinen alle passenden Vorgänge.

## Discord-Benachrichtigungen

Lege das Bot-Token als serverseitige Umgebungsvariable `DISCORD_BOT_TOKEN` fest. Der Bot muss in den unten genannten Channels Nachrichten senden und Embeds einbetten dürfen. Das Token wird weder im Repository gespeichert noch an den Browser ausgegeben. Die Channel-IDs sind in `server.js` hinterlegt.

Benachrichtigt werden Bewerbungseingänge, Anträge, Beförderungen, Ernennungen, Personalversetzungen, Patientenaufnahmen, Rettungsdienst-Voranmeldungen, Patientenverlegungen, Konsilanfragen, Entlassungen, OP-Planungen, Operationsberichte und Verlegungen auf die Intensivstation. Enthält ein Operationsbericht Anästhesieangaben, wird außerdem der Anästhesie-Channel benachrichtigt. „Ernennung“ ist eine eigene Personalmaßnahme in der Personalakte.

Die Website sendet Benachrichtigungen per Discord-REST-API mit dem Bot-Token. Dafür muss kein dauerhaft laufender Gateway-Bot auf Vercel betrieben werden; der Bot kann in Discord deshalb als offline erscheinen und trotzdem Nachrichten versenden.

Discord-Nachrichten zu Patientenereignissen enthalten keine Patientennamen, Fallkennungen, Diagnosen, Gründe, Zimmer oder medizinischen Einzelheiten. Sie enthalten nicht-identifizierende Prozessinformationen wie Zielbereiche, Verlegungsrichtung, Status und Übergabezeit und verweisen für weitere Details auf die geschützte Patientenakte. Bewerbungs- und Antragsnachrichten enthalten Bereich bzw. Antragsart und eine kurze Vorgangsreferenz, nicht Namen, Kontaktdaten oder Freitext.

`DISCORD_WEBHOOK_URL` wird vorübergehend als Einzel-Webhook-Fallback für Bewerbungen, Anträge und Rettungsdienst-Voranmeldungen unterstützt. Für die Weiterleitung an die einzelnen Channels ist `DISCORD_BOT_TOKEN` erforderlich.

PowerShell-Beispiel für eine lokale Sitzung:

```powershell
$env:DISCORD_BOT_TOKEN = 'dein-bot-token'
npm start
```

## Vercel-Deployment mit Neon

Die Vercel-Version verwendet Neon für dauerhafte Daten. In den Projekteinstellungen von Vercel unter **Settings → Environment Variables** mindestens `DATABASE_URL` (Neon-Verbindungszeichenfolge) und `DISCORD_BOT_TOKEN` setzen; für Rettungsdienst-Voranmeldungen ist zusätzlich `RETTUNGSDIENST_API_KEY` erforderlich, `DISCORD_WEBHOOK_URL` ist optional. Variablen für Production, Preview und Development passend setzen und danach neu deployen. Schlüssel und Tokens bleiben ausschließlich serverseitig.

Vercel stellt die Website-Dateien aus `public/` bereit und leitet `/api/*` an `api/index.js` weiter. `vercel.json` enthält das Rewrite; API-Aufrufe benötigen die `DATABASE_URL`. Ohne sie antwortet die Vercel-API mit einem Konfigurationsfehler, statt Daten im kurzlebigen Function-Dateisystem abzulegen. Lokal ohne `DATABASE_URL` bleibt `npm start` beim bisherigen JSON-Speicher.

Der Portal-Datensatz kann einmalig und ausdrücklich von einem lokalen Rechner importiert werden. Die Neon-CLI legt `DATABASE_URL` in `.env.local` ab; `npm run db:import` lädt diese Datei ebenfalls. Führe den Import nur dann aus, wenn die Ziel-Datenbank noch keine Portal-Daten enthält:

```powershell
npm run db:import -- --confirm
```

Der Import bricht ab, wenn in Neon bereits Portal-Daten liegen, und setzt Browser-Sitzungen zurück; Mitarbeitende müssen sich nach dem Umzug erneut anmelden. Das Skript wird nicht automatisch beim Deployment ausgeführt. Bewahre die Datenbank-Verbindungszeichenfolge geheim auf und führe vor dem Import ein Backup durch. Das Portal speichert den Zustand als einzelnes JSONB-Dokument; es ist als kleiner Rollenspiel-MVP gedacht, nicht als Datenbank für echte Patientendaten oder einen regulierten Produktivbetrieb.

## Rettungsdienst-Voranmeldung anbinden

Die andere Website behält ihr bestehendes System. Ihre betreibende Person ergänzt eine **serverseitige** Übermittlung per HTTPS-`POST` an `https://<deine-ukf-domain>/api/prearrivals`. Ein Zugang zu ihrer Datenbank ist nicht erforderlich. Schlüssel dürfen nicht im Browser-Code stehen.

Erzeuge einen langen zufälligen Schlüssel beispielsweise mit `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Setze ihn auf Vercel unter **Settings → Environment Variables** als `RETTUNGSDIENST_API_KEY` für die benötigte Umgebung und deploye neu. Die andere Person hinterlegt denselben Schlüssel vertraulich auf ihrem Server. Nicht in Git, Chat oder Browser-Code eintragen. Lokal kann er so gesetzt werden:

```powershell
$env:RETTUNGSDIENST_API_KEY = 'ein-lang-zufaelliges-secret'
npm start
```

Die externe Website sendet `Content-Type: application/json` und den Schlüssel als Header `X-API-Key` (alternativ `Authorization: Bearer <Schlüssel>`). Ohne konfigurierten Schlüssel antwortet die Schnittstelle mit HTTP 503, bei falschem Schlüssel mit 401.

Jede Meldung benötigt eine **dauerhaft eindeutige `externalId`** (höchstens 160 Zeichen), die vor dem ersten Versand im Rettungsdienstsystem gespeichert wird und bei Wiederholungen gleich bleibt. Die andere Person muss die unten gezeigten Felder aus ihrem Datenformat zuordnen. Weitere Felder sind optional; Namen dürfen fehlen. Beispiel mit ausschließlich fiktiven Daten:

```json
{
  "externalId": "rettungsdienst-voranmeldung-12345",
  "unit": "RTH 1",
  "sender": "Rettungsdienst",
  "contact": "Name oder Funknummer",
  "arrivalTime": "2026-12-26T14:30",
  "destination": "Schockraum",
  "firstName": "Max",
  "lastName": "Mustermann",
  "codename": "",
  "dob": "",
  "dobUnknown": true,
  "estimatedAge": 45,
  "gender": "Männlich",
  "allergies": "Keine bekannt",
  "diagnosis": "",
  "incident": "Sturz aus 3 Metern",
  "interventions": "xABCDE, Infusion",
  "medications": "Fentanyl 100 µg",
  "assessment": {
    "x": "", "a": "", "b": "", "c": "", "d": "", "e": ""
  },
  "vitals": {
    "bloodPressure": "120/80",
    "pulse": "88",
    "temperature": "36.8",
    "oxygen": "98",
    "respiratoryRate": "16",
    "bloodGlucose": "96",
    "etco2": ""
  },
  "note": ""
}
```

Eine erfolgreiche neue Meldung liefert HTTP 201 mit `id`, `patientId`, `caseId`, `missionId` und `duplicate: false`. Wird exakt dieselbe normalisierte Meldung mit derselben `externalId` erneut gesendet, liefert HTTP 200 dieselben IDs und `duplicate: true`; es entsteht keine zweite Akte oder Mission. Dieselbe ID mit anderen Daten liefert HTTP 409: Aktualisierungen werden nicht automatisch übernommen und müssen im Portal bearbeitet werden. Bei fehlender ID oder ungültigen Angaben folgt HTTP 400. Bei Netzwerkfehlern oder HTTP 5xx soll mit derselben ID und denselben Daten erneut gesendet werden; andere Fehler müssen geprüft werden.

Jede neue Meldung erstellt zusätzlich eine verknüpfte Patientenakte mit Status **Voranmeldung**, zunächst ohne Raum und Bett. Fehlt die Identität, wird der Deckname „Unbekannter Patient“ verwendet. Stammdaten, Vitalwerte und xABCDE werden übernommen; die vollständige Meldung mit Diagnose und Medikamenten bleibt über den Link zur Voranmeldung sichtbar. Das Klinikteam weist in der Akte später ein freies Bett zu; erst dann ist der Status **Stationär**. Der gemeldete Zielbereich ist lediglich ein Hinweis und reserviert keinen Platz.

Die Daten werden lokal in `data/clinic.json` bzw. auf Vercel in Neon gespeichert. Voranmeldungen erscheinen im Klinikportal und können im vorgesehenen Discord-Channel angekündigt werden; medizinische Details bleiben im Portal. Bestehende Integrationen müssen vor dem nächsten Versand eine `externalId` ergänzen und einen Schlüssel konfigurieren.

Angemeldete Mitarbeitende aller Rollen erhalten bei neuen Voranmeldungen eine Portalbenachrichtigung. Für den kurzen Alarmton muss in jedem geöffneten Tab die Glocke aktiviert werden; für Systembenachrichtigungen muss außerdem die Browserberechtigung erteilt werden. Das Portal muss geöffnet und angemeldet bleiben; Browser können Hintergrund-Tabs verzögern oder anhalten. Die Überprüfung erfolgt ungefähr alle zehn Sekunden und ersetzt kein zuverlässiges Alarmsystem.

Für die Liora-Integration kann `report` als optionaler vollständiger Einsatzbericht (maximal 50.000 Zeichen) mitgesendet werden. Er ist nur im geschützten Voranmeldungsdetail sichtbar. `POST /api/prearrivals/status` nimmt mit demselben `X-API-Key` eine Liora-`externalId` entgegen und gibt Empfangsreferenz sowie Meldestatus zurück; so kann Liora den Stand ohne Zugriff auf die Klinikdatenbank abfragen. Statuswerte: `Neu`, `In Bearbeitung`, `Übernommen`, `Abgelehnt` und `Archiviert`. Eine bereits stationär aufgenommene Patientenakte kann nicht nachträglich als abgelehnt markiert werden. Details zur getrennten Vercel-Einrichtung stehen in [VORANMELDUNG_SETUP.txt](./VORANMELDUNG_SETUP.txt).

## Bereiche und Rollen

- **Administration:** Das ursprüngliche Administrationskonto und aktive Mitarbeitende der gesamten Abteilung Klinikleitung mit verknüpftem Konto haben Administratorrechte. Nur die Administration kann Konten zuordnen, die Zusatzrolle Personalverwaltung vergeben und die Zugehörigkeit zur Klinikleitung ändern. Eine Personalakte kann höchstens ein Konto erhalten; ein Konto kann höchstens einer Personalakte zugeordnet werden.
- **Personalverwaltung:** Die Zusatzrolle in einer aktiven Personalakte schaltet für deren verknüpften Klinikzugang Bewerbungen und Personalverwaltung frei. Bisherige Personalverwaltungskonten werden zu Klinikzugängen; bei verknüpften Personalakten wird die Zusatzrolle übernommen, bei nicht verknüpften entfällt sie. Änderungen werden nach Neuladen des Portals in der Navigation sichtbar.
- **Psychologie und Psychiatrie:** Anträge im eigenen Mitarbeiter-Reiter prüfen, intern notieren, den Status pflegen und über das geschützte Portal mit Antragstellenden schreiben.
- **Klinikteam:** Patienten aufnehmen, Akten und Vitalwerte pflegen, Vitalverläufe einsehen, verlegen, Konsile anfragen, Operationen planen/dokumentieren und entlassen.
- **Arbeitsabläufe:** Mitarbeitende sehen Aufgaben mit Zuständigkeit, Frist und Priorität, erstellen und bestätigen Schichtübergaben, pflegen wiederverwendbare Checklisten-Vorlagen, starten Checklisten, planen Dienste und sehen persönliche Benachrichtigungen sowie einen Ablauf-Aktivitätsverlauf. Zuweisungen und Übergaben benachrichtigen verknüpfte Klinikzugänge. Dieser Bereich ist für Klinikteam und Administration sichtbar; wegen der gemeinsamen Sichtbarkeit dürfen hier keine Patientennamen oder medizinischen Angaben eingetragen werden.
- **Patientenakte:** Unter „Akte bearbeiten“ stehen Stammdaten, medizinische Angaben und Notfallkontakte. Vitalwerte und xABCDE werden über eigene Schaltflächen unter „Versorgung“ bearbeitet; die Rettungsdienstübergabe und ihr Protokoll bleiben erhalten.
- **Patientenübersicht:** Aktuelle Fälle und Voranmeldungen stehen im ersten Reiter, entlassene Fälle im separaten Reiter „Entlassene Patienten“. Beide Reiter sind durchsuchbar; die frühere Akte bleibt auch bei einer Wiederaufnahme auffindbar.
- **Wiederaufnahme:** Bei „Patient aufnehmen“ lassen sich bestehende Akten nach Namen oder Fall-ID suchen. Vor der Auswahl Identität und Geburtsdatum prüfen; Namensgleichheit allein verknüpft keine Personen. Eine ausgewählte entlassene Akte erzeugt einen neuen Fall mit eigener Fall-ID und vorausgefüllten Stammdaten und Kontakten. Frühere Diagnosen, Dokumente und weitere Vorgeschichte bleiben im jeweiligen verknüpften Aufenthalt unter „Weitere Aufenthalte“ sichtbar; aktuelle Befunde werden nicht automatisch übernommen. Besteht bereits ein offener verknüpfter Fall, ist keine weitere Wiederaufnahme möglich. Rettungsdienst-Voranmeldungen werden nicht automatisch mit bestehenden Akten verknüpft.
- **Fall- und Einsatzkoordination:** Jede Akte hat eine gemeinsame Fall-ID. Der Reiter „Fall & Einsatz“ verknüpft Rettungsdiensteinsätze, Fallverantwortung, nächsten Schritt und Frist. Aufnahme-Checklisten starten bei einer stationären Aufnahme; eine Entlassungs-Checkliste kann für stationäre Patienten angelegt und in der Akte abgearbeitet werden.
- **Rettungsdienst und Luftrettung:** „Einsätze“ verwaltet RTW, NEF, KTW, RTH und ITH sowie die Verfügbarkeit, Besatzung, Ziel und Statuszeitpunkte. Einsatzstatus werden der Reihe nach fortgeschrieben; ein gebundenes Rettungsmittel wird erst nach Abschluss oder Abbruch wieder verfügbar. Voranmeldungen erhalten automatisch eine verknüpfte Rettungsdienstmission; eine bestätigte Übernahme wird in deren Verlauf festgehalten.
- **Vitalverlauf:** Die Diagramme zeigen die letzten zwölf Messungen mit automatisch skalierter Wertachse und maßstabsgetreuer Zeitachse. Die Achsenwerte sind Skalenteilungen, keine medizinischen Normalbereiche.
- **Konsile:** Aktive Fachärzt:innen, Oberärzt:innen und Chefärzt:innen können mehrere Fachrichtungen erhalten und sehen im eigenen Konsil-Postfach nur Anfragen ihrer eingetragenen Fachrichtungen. Sie können Status, ärztliche Rückmeldung und fachinterne Notizen pflegen. Die Rückmeldung erscheint für das Behandlungsteam in der Patientenakte; interne Notizen werden nicht über die allgemeine Patienten-API ausgegeben.
- **Patientendokumente:** Entlassungen legen einen Entlassungsbrief als Entwurf an. Der zugewiesene Arzt gibt ihn frei. Weitere Arztbriefe (z. B. an die Justiz) enthalten Diagnose, Befunde, Behandlung, Verlauf, Empfehlungen und Patientendaten; freigegebene Briefe können über den Browser als PDF gespeichert werden.
- **OP-Berichte:** Der Abschluss einer geplanten OP und ihr Bericht werden gemeinsam gespeichert. Ohne exakt passende OP-Vorlage muss eine Vorlage ausdrücklich ausgewählt werden; Angaben sind vor dem Speichern zu prüfen.
- **Rettungsdienstprotokoll:** Sieben Vitalparameter inklusive Blutzucker, ETCO₂ und Atemfrequenz, strukturierte xABCDE-Beurteilung und dokumentierte Rettungsdienstmedikamente. Das Protokoll kann als HTML heruntergeladen und im Browser gedruckt bzw. als PDF gespeichert werden.
- **Aufbewahrung:** Dokumente werden 14 Tage nach Erstellung archiviert und vier Kalendermonate nach Archivierung endgültig gelöscht. Der Server prüft die Fristen beim Start und danach minütlich.
- **Datei-Upload:** Unter „Verlauf & Dokumente“ können Klinikteam und Administration PDF-, PNG- und JPEG-Dateien hochladen und herunterladen. Pro Datei sind 512 KB, pro Patientenakte insgesamt 20 Dateien und 5 MB erlaubt; archivierte Dateien zählen bis zu ihrer Löschung mit. Es gelten dieselben Aufbewahrungsfristen wie für andere Dokumente. Die Dateien werden im Portal-Datensatz gespeichert, nicht im Object Storage. Keine echten medizinischen oder besonders sensiblen Daten hochladen.
- **Patientenziel:** Bei Aufnahme und Verlegung zuerst Schockraum, Notaufnahme, Diagnostik, Intensivstation, Normalstation oder OP wählen; danach einen freien passenden Raum/Bettplatz auswählen. Der Notaufnahme-Bettenraum hat sieben separat belegbare Betten; ITS Monitoring ist kein Patientenziel.
- **Aufnahme und Diagnosen:** Aufnahmen sind in Stammdaten, Aufnahmegrund, Aufnahmeziel, medizinische Angaben, Kontakte und Vitalwerte gegliedert. Gesicherte Diagnosen und Verdachtsdiagnosen werden mit Begründung in der Patientenakte protokolliert.
- **Sichtungskategorien:** SK I wird rot, SK II gelb, SK III grün und SK IV blau angezeigt; die Kategorie und Farbe stehen zusätzlich als Text dabei.
- **Medikamenten-Wiki:** Die Suche findet Medikamente anhand von Name, Wirkstoffklasse oder angegebenen Anwendungsbereichen. Bei einigen Indikationen erscheinen auch verwandte Begriffe; der jeweilige Anwendungsbereich steht direkt beim Treffer. Die Übersicht ersetzt keine Prüfung von Indikation und Kontraindikationen.
- **Gebäudeplan:** Separate Übersicht aller 91 nummerierten Räume plus WCs, Treppenräume, Aufzüge und Flurverbindungen auf EG, OG 1 und OG 2; Aufnahme und Verlegung erfolgen nicht über die Karte.

Lokal werden die Daten in `data/clinic.json`, auf Vercel in Neon gespeichert; Vitalmessungen und Dokumente werden direkt der Patientenakte zugeordnet. Passwörter liegen nur als scrypt-Hashes vor. Sitzungen sind HttpOnly-Cookies und laufen nach zwölf Stunden ab.

## Betriebshinweis

Dieser MVP ist für fiktive Rollenspiel-Daten und den lokalen Betrieb ausgelegt. Er ist nicht für echte Patientendaten oder den ungeschützten Einsatz im Internet bestimmt. Für einen öffentlichen Produktivbetrieb sind mindestens HTTPS, eine Datenbank mit Backups, Rate-Limits, ein belastbares Berechtigungs-/Auditkonzept und Datenschutzprüfung erforderlich. Rollen-Konten haben derzeit keine Selbstbedienungsfunktion zum Passwortwechsel.
