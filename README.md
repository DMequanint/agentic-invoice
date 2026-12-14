# Agentic Invoice — Ausnahmebearbeitung für Rechnungen

Phase-3-Prototyp (**Limited Workflow Automation**, aufbauend auf dem Controlled Pilot) für
**Invoice Exception Resolution** gemäß der technischen Spezifikation in
`agentic-invoice-and-action-control-technical-spec.md`.

**Sprache / Locale:** Deutsch (`de`) ist der Standard; Englisch (`en`) und Französisch (`fr`)
sind verfügbar. UI-Texte, Reviews, Fehlermeldungen sowie Datums- und Betragsformate folgen der
gewählten Sprache. Interne Bezeichner, Rule-IDs und API-Felder bleiben sprachunabhängig und
maschinenlesbar.

## Scope dieses Prototyps

Enthalten:

- Upload und sichere Ablage von Rechnungsdateien (Original bleibt unverändert, SHA-256-Hash)
- Parsing von EN-16931-konformem UBL-XML (profilfähig erweiterbar) sowie PDFs mit eingebettetem strukturiertem XML (z. B. ZUGFeRD/Factur-X-Hybride); reine Scan-PDFs werden mit klarer Meldung abgelehnt
- Deterministische Validierung mit stabilen Rule-IDs und Versionsnummer
- Exakte Geldarithmetik über `BigInt`-Minderleinheiten (keine Floating-Point-Zahlen)
- Duplicate-Erkennung und optionale Abgleich mit Bestelldaten
- Exception-Cases mit Zuweisung, Kommentaren, Auflösung und Audit-Historie
- Bounded KI-Zusammenfassung als **Vorschlag**, nie als Beweis
- Prüfbare Rückfrageentwürfe mit exaktem Empfänger, Text, Bewegsquellen und Auswirkung — ohne Versand
- Mandantenbezogene Pilot-Kennzahlen für Bearbeitungszeit, Warteschlange und Vertrauenssignale
- Eine freigegebene, richtliniengesteuerte Schreibaktion: `internal_outbox`-Eintrag für einen geprüften Rückfrageentwurf
- Angrenzender Workflow **Supplier Change Verification**: Lieferantenstammdaten, getrennt gepflegte Vertrauenskanäle, unabhängige Verifikation, hash-gebundene Freigabe und kontrollierte Anwendung mit Abgleich
- Abgesicherter **E-Mail-Eingang** mit mandantenbezogenem Intake-Token, Absender-Allowlist und Message-ID-Dedupe
- Versionierte REST-API unter `/v1`, Correlation-IDs, Idempotency-Keys, Tenant-Scoping
- Web-Oberfläche (Next.js App Router) und separater Verarbeitungs-Worker

Nicht enthalten (bewusst):

- Zahlungen, Buchungseinträge und autonome Entscheidungen
- Externe ERP-/Bank-Konnektoren für Lieferantenänderungen ohne explizite Konfiguration; ohne
  `SUPPLIER_DIRECTORY_URL` schreibt der Prototyp ausschließlich in die lokale autoritative
  Lieferantenakte

Authentifizierung und Rollen erfolgen über selbst gehostetes Better Auth mit einer lokalisierten
Anmelde- und Registrierungsoberfläche (siehe unten).

## Lokalisierung

Die Oberfläche, API-Fehler, deterministische Findings und KI-Vorschläge nutzen getippte Kataloge.
Locale-Auswahl: `invoice-locale`-Cookie > `Accept-Language`; API-Anfragen können zusätzlich
`x-locale` senden. Ohne Treffer wird `de` verwendet. Die UI bietet einen Sprachwechsel im Header;
Datums-, Zeit- und Währungsformate nutzen `de-DE`, `en-GB` bzw. `fr-FR`.

Kataloge:

- `packages/domain/src/localization.ts` — Locale-Registry, Parser, Interpolation
- `packages/domain/src/messages.ts` — Finding-Texte und Labels
- `packages/domain/src/errors.ts` — Fehlermeldungen
- `packages/ai/src/messages.ts` — KI-Zusammenfassungen und Rückfrageentwürfe
- `apps/web/src/lib/locale-messages.ts` — UI-Texte

Neue Sprache: Eintrag in `SUPPORTED_LOCALES`, `LOCALE_TAGS` und allen Katalogen ergänzen.
`AppError` speichert `details.messageKey` und `details.messageParams`; die API lokalisiert die
Nachricht beim Response. Fachliche Identifikatoren, Audit-Typen und Versionsstrings bleiben stabil.

## Architektur

Lokaler Betrieb:

```
Next.js (apps/web)
  ├── UI (de/en/fr, Cookie + Sprachwechsel)
  └── REST-API /v1  ──┐
                       ├── SQLite (node:sqlite, gemeinsamer Datenspeicher)
Worker (apps/worker) ──┘   + Dateisystem (quarantänisierte Objekte)
        └── Parser → Validierung → Duplikate/Abgleich → Case → Audit
```

Cloud-SaaS-Ziel:

```
Next.js (apps/web)
  ├── UI + REST-API /v1
  └── /api/inngest ── Inngest-Funktionen (packages/jobs)
                          └── Parser → Validierung → Case → Audit
PostgreSQL (packages/data, Prisma-Schema)  +  S3-kompatibler Objektspeicher
```

Neue Pakete: `data` enthält das Prisma-Schema inklusive Better-Auth-Tabellen,
`jobs` enthält den Inngest-Client und die Verarbeitungsfunktion. Inngest wird über
`INNGEST_ENABLED=true` aktiviert; ohne Flag bleibt der lokale Worker/Poll-Betrieb
aktiv. Die Domain-Logik bleibt unverändert und weiterhin von der KI-Assistenz
getrennt: ohne KI bleiben Parsing, Validierung und Prüfung funktionsfähig.

Packages:
domain — Versionierte Modelle, Money/Decimal, Fehlercodes
processing — Parser, Regeln, Engine, Abgleich
infra — Persistenz, Objektspeicher, Queue, Sicherheit, Logging
data — Prisma-Schema und PostgreSQL-Client
jobs — Inngest-Events und durable Verarbeitung
ai — Bounded Assistant mit striktem Schema und Stub-Provider
services — Anwendungsfälle und Transaktionsgrenzen

## Schnellstart

```bash
pnpm install
cp .env.example apps/web/.env.local
openssl rand -base64 32
pnpm dev        # Next.js auf http://localhost:3000
pnpm worker     # in zweitem Terminal: Job-Verarbeitung
pnpm test
pnpm typecheck
```

Produktionsbetrieb (Container-Image, Compose, Health-/Metrics-Endpunkte, Backup/Restore
und Incident-Runbook): siehe `docs/RUNBOOK.md`. Sicherheitsmodell und Pentest-Checkliste:
`docs/SECURITY-REVIEW.md`; Service-Level-Ziele: `docs/SLO.md`.

Den ausgegebenen Wert als `BETTER_AUTH_SECRET` in `apps/web/.env.local` eintragen. Danach in der
App registrieren und unter `/onboarding` eine Organisation anlegen oder aktivieren. Der Tenant
wird aus der aktiven Better-Auth-Organisation abgeleitet (`organizationId` → stabile UUID), der
Benutzer aus der Better-Auth-User-ID. Ohne aktive Organisation erhält ein Benutzer Leserechte
und darf Rechnungen hochladen, aber keine Fälle bearbeiten.

Beispielrechnungen liegen unter `fixtures/invoices/`. Vorlagen für Umgebungsvariablen stehen in
`.env.example`; Geheimnisse stehen ausschließlich in `apps/web/.env.local` (nicht eingecheckt).
Das Domänen-Schema wird von `node:sqlite` angelegt; die Better-Auth-Tabellen liegen in einem
eigenen, in `apps/web/src/lib/auth.ts` definierten Schema und werden über `better-sqlite3` in
derselben Datenbankdatei initialisiert. Die Trennung verhindert langsame Testdatenbanken durch
unrelated Auth-Tabellen.

Für den Cloud-Betrieb `DATABASE_URL` setzen und `pnpm db:deploy` ausführen. Das Prisma-Schema
deckt Domänen- und Better-Auth-Tabellen ab. Objekte können über `S3_BUCKET`, `S3_ENDPOINT`,
`S3_REGION` und optional statische Credentials in einen S3-kompatiblen Speicher; die Klasse
`S3ObjectStore` liegt in `packages/infra/src/object-store.ts`. Für automatische Verarbeitung
`INNGEST_ENABLED=true` setzen, `INNGEST_EVENT_KEY`/`INNGEST_SIGNING_KEY` konfigurieren und die
Next.js-Route `/api/inngest` beim Inngest-Dashboard registrieren. Lokal `INNGEST_DEV=1` setzen;
`pnpm inngest:dev` startet den Inngest-Dev-Server gegen diese Route.

## Authentifizierung und Rollen (Better Auth)

- Selbst gehostete E-Mail/Passwort-Authentifizierung ohne externen Identitätsdienst.
- Eigene deutsche Oberflächen unter `/sign-in`, `/sign-up` und `/onboarding`; alle geschützten
  Seiten und `/api/v1` prüfen die Sitzung serverseitig.
- Statische Better-Auth-Rollen: `owner`, `admin`, `reviewer`, `member`. Neue Organisationen
  erhalten `admin`; `reviewer` darf Fälle bearbeiten.
- Rollenmapping in die Domäne:
  - `owner` oder `admin` → `viewer`, `reviewer`, `admin`
  - `reviewer` oder `billing_manager` → `viewer`, `reviewer`
  - ohne aktive Organisation / `member` → `viewer`
- Nur `reviewer` darf Fälle bearbeiten, Kommentare schreiben und Vorschläge erzeugen;
  `admin` darf eskalieren und Findings überstimmen.
- Der Ersteller eines Vorschlags darf die zugehörige Freigabe nicht selbst entscheiden.
  Freigaben sind zusätzlich an die Fall-Version und den Payload gebunden.

## Phase 2 — Controlled Pilot

- Rückfrageentwürfe werden serverseitig ausschließlich aus freigegebenen, strukturierten Feldern
  erzeugt. Die Oberfläche zeigt Empfängerrolle, Betreff, exakten Text, Bewegsquellen und Auswirkung
  vor der Freigabe; der Client kann den Entwurfstext nicht überschreiben.
- Nach Freigabe wechselt der Fall in `waiting_external`. Es gibt bewusst **keinen** SMTP-, Webhook-,
  ERP- oder Zahlungsversand. Der Entwurf bleibt im Freigabe-Kontext und wird nie automatisch
  externalisiert.
- Zusätzliche Audit-Ereignisse (`clarification_draft.prepared`,
  `clarification_draft.released_for_review`) machen Inhalt und Freigabe nachvollziehbar, ohne
  Kontodaten oder Rohtexte aus Dokumenten zu speichern.
- Unter `/betrieb` und `GET /api/v1/pilot-metrics` (nur `admin`) werden mandantenbezogene Kennzahlen
  aus Audit-Ereignissen abgeleitet: Mediane Verarbeitungs- und Freigabewartezeit,
  Verarbeitungsfehler, Warteschlange, KI-Nichtverfügbarkeit, überstimmte Findings und
  Wiederöffnungsquote.
- Der Pilot bleibt damit bei der Spezifikationsgrenze: keine E-Mail-Ingest, keine Zahlung, keine
  Buchung und keine Schreibzugriffe auf Fremdsysteme.

## Phase 3 — Limited Workflow Automation

- Es ist genau eine autorisierte Schreibaktion registriert: `clarification_outbox.record`. Sie
  übernimmt ausschließlich einen zuvor freigegebenen Rückfrageentwurf in einen internen Outbox-Eintrag.
- Die Aktion ist über `pilot-v1` richtliniengesteuert: `reviewer` darf sie vorschlagen, `admin`
  darf sie freigeben. Policy-Entscheidungen, Rollen, Grundcodes und Ablaufzeit werden auditiert.
- Der Outbox-Eintrag ist an Entwurfs-ID, Entwurfs-Fingerprint, Fallversion und Policy-Version
  gebunden. Ein eindeutiger `action_fingerprint` macht die Ausführung idempotent.
- Die Ausführung läuft atomar mit Freigabeentscheidung, Statuswechsel und Audit-Ereignis. Es gibt
  keinen SMTP-, Webhook-, ERP-, Buchungs- oder Zahlungsversand; `sendStatus` bleibt `not_sent`.
- Der Eintrag wird im Fall Detail und als Kennzahl `outboxEntriesRecorded` unter `/betrieb` sowie
  über `GET /api/v1/pilot-metrics` sichtbar.
- Zahlungs- und Buchungsfreigaben, externe Konnektoren und autonome Entscheidungen bleiben weiterhin
  ausdrücklich außerhalb dieses Prototyps. Vor einem Produktiveinsatz sind Datenverarbeitung,
  Sicherheit, Rechts-, Steuer-, Support- und Incident-Prozesse gesondert zu prüfen.

## Supplier Change Verification (angrenzender Workflow)

Gemäß Spezifikation §5 als separater, manueller Prototyp umgesetzt. Der zentrale Grundsatz:
**eine Anfrage ist kein Identitätsnachweis.**

- Lieferantenstammdaten und Vertrauenskanäle werden über separate Endpunkte gepflegt. Ein
  Vertrauenskanal muss **vor** der Änderungsanfrage bestehen; Kontaktdaten aus der Anfrage selbst
  können eine Verifikation nie belegen.
- Änderungsfälle vergleichen aktuelle und vorgeschlagene Werte pro Feld, inklusive Quelle und
  Risikomerkmalen (`payment_destination_change`, `legal_identity_change`, …).
- Bankdaten (IBAN/BIC) sind standardmäßig maskiert und nur für `admin` vollständig sichtbar;
  Audit-Einträge enthalten niemals vollständige Kontodaten.
- Die Freigabe ist an den `changeSetHash` (Lieferant, Version, normalisierte Feldwerte) gebunden.
  Verifikationen werden an denselben Hash gebunden; jede Änderung des Änderungssatzes macht
  offene Freigaben ungültig und erfordert eine neue Verifikation.
- Trennung von Pflichten: die anfragende Person kann nicht selbst verifizieren oder freigeben;
  die verifizierende Person kann nicht freigeben. Die Freigabe von Änderungen an Bankdaten
  erfordert `admin`.
- Die Anwendung (`apply`) ist idempotent, prüft die aktuelle Lieferantenversion und verifiziert
  die autoritative Akte nach dem Schreiben. Bei einer parallelen Stammdatenänderung wechselt der
  Fall in `uncertain`; erst ein erfolgreicher Abgleich (`reconcile`) bestätigt die Änderung.
- Es gibt keine Zahlungsausführung, keine automatische Freigabe anhand von KI-Konfidenz und keinen
  externen Konnektor. Neue Lieferanten ohne Stammdatensatz können über die API angelegt werden,
  benötigen aber einen eigenen Onboarding-Prozess.

Richtlinie und Konnektor:

- Die Mandantenrichtlinie (Freigaberolle, Trennung von Pflichten, verlangte bestätigte
  Verifikation, Ausnahme-Erlaubnis, Ablaufzeit) ist versioniert gespeichert und über
  `GET/PUT /api/v1/supplier-change-policy` (nur `admin`) änderbar. Jede Policy-Version wird in
  Audit-Ereignissen referenziert.
- Die Anwendung schreibt über einen austauschbaren `SupplierDirectoryAdapter`. Standard ist die
  lokale autoritative Akte; mit `SUPPLIER_DIRECTORY_URL` wird ein eng begrenzter HTTP-Adapter
  (Bearer-Token, Idempotency-Key, Timeout) aktiv. Nach jedem Schreibvorgang wird die autoritative
  Akte erneut gelesen; Abweichung oder Konnektorfehler führen zu `uncertain` und erfordern
  `reconcile`.

Endpunkte:

```
GET    /api/v1/suppliers
POST   /api/v1/suppliers
GET    /api/v1/suppliers/{supplier_id}/trusted-contacts
POST   /api/v1/suppliers/{supplier_id}/trusted-contacts
POST   /api/v1/supplier-change-cases
GET    /api/v1/supplier-change-cases?status=&supplier_id=&cursor=
GET    /api/v1/supplier-change-cases/{case_id}
POST   /api/v1/supplier-change-cases/{case_id}/verification-records
POST   /api/v1/supplier-change-cases/{case_id}/approval-proposals
POST   /api/v1/supplier-change-cases/{case_id}/amend
POST   /api/v1/supplier-change-cases/{case_id}/apply
POST   /api/v1/supplier-change-cases/{case_id}/reconcile
POST   /api/v1/supplier-change-cases/{case_id}/cancel
POST   /api/v1/supplier-change-cases/{case_id}/reopen
POST   /api/v1/supplier-change-cases/{case_id}/escalate
GET    /api/v1/supplier-change-cases/{case_id}/audit-events
POST   /api/v1/approvals/{approval_id}/decision
GET    /api/v1/supplier-change-policy
PUT    /api/v1/supplier-change-policy
```

## E-Mail-Eingang (abgesichert)

Gemäß Spezifikation §3.5 wird E-Mail-Ingest erst mit Mandantentrennung, Spam-Abwehr und
Absenderprüfung angeboten:

- `POST /api/v1/email-intake` authentifiziert sich nicht über eine Benutzersitzung, sondern über
  ein mandantenbezogenes Intake-Token (`x-intake-token`). Tokens werden ausschließlich gehasht
  gespeichert und über `POST /api/v1/email-intake-token` (nur `admin`) erzeugt bzw. rotiert; eine
  Rotation macht das alte Token sofort ungültig.
- Absender müssen gegen eine mandantenbezogene Allowlist passen (`POST /api/v1/email-senders`,
  exakte Adresse, `@domain` oder Domain). Unbekannte Absender werden abgewiesen und auditiert.
- Akzeptiert wird genau ein XML- oder PDF-Anhang; Größen-, Typ- und Inhaltsprüfungen der bestehenden
  Pipeline gelten unverändert. Duplikate werden über die Message-ID erkannt. Herkunft (Absender,
  Betreff, Empfangszeit, Anhang-Hash) wird protokolliert, der Originalanhang quarantänisiert.
- Es gibt keine Verarbeitung von HTML-Mailtext als Anweisung und keine Zahlung oder Buchung als
  Folge eines Eingangs.
- Optional (`EMAIL_REQUIRE_SENDER_AUTH=true`) verlangt der Eingang vom Provider übermittelte
  SPF/DKIM/DMARC-Ergebnisse mit Domain-Alignment zum Absender; fehlende, fehlgeschlagene oder
  nicht ausgerichtete Ergebnisse werden abgewiesen und auditiert.

```
POST   /api/v1/email-intake
GET    /api/v1/email-senders
POST   /api/v1/email-senders
GET    /api/v1/email-intake-token
POST   /api/v1/email-intake-token
```

## Weitere Bausteine

- **Action-Registry** (`packages/domain/src/action-registry.ts`): einheitlicher Katalog registrierter Aktionen mit Risikostufe und Kennzeichnung, ob eine menschliche Freigabe erforderlich ist.
- **Mandantenrichtlinie**: versionierte Supplier-Change-Policy in der Datenbank; Admin-API `GET/PUT /api/v1/supplier-change-policy`, Editor unter `/supplier-changes`.
- **E-Mail-Eingang**: Intake-Token (`POST /api/v1/email-intake-token`), Absender-Allowlist (`/api/v1/email-senders`), abgesicherter Provider-Endpunkt `POST /api/v1/email-intake`, Monitoring unter `/betrieb`.
- **Tochtergesellschaften**: `subsidiaries` mit Mitgliedschaften (`/api/v1/subsidiaries`), Lieferanten-Scoping und Root-Migration; Zahlungsvorschläge tragen eine `subsidiary_id`. Lieferanten können explizit gruppenweit geteilt werden (`POST /api/v1/subsidiaries/{id}/suppliers/{supplier_id}/share`, ohne Übernahme von Bankdaten), und `GET /api/v1/subsidiaries/report` liefert aggregierte Kennzahlen je zugänglicher Gesellschaft ohne sensible Werte.
- **Zahlungsvorbereitung** (`/api/v1/payment-proposals`): Vorschlag aus Rechnungen, Vier-Augen-Freigabe mit Hash-Bindung, SEPA-Review-Artefakt ohne Bankdaten sowie Abgleich mit Kontoauszugszeilen. Es werden keine Überweisungen ausgeführt.

## API (Auszug)

```
POST   /api/v1/documents
GET    /api/v1/documents/{document_id}
POST   /api/v1/documents/{document_id}/process
GET    /api/v1/invoices/{invoice_id}
GET    /api/v1/invoices/{invoice_id}/findings
GET    /api/v1/cases?status=&assignee=&supplier=&cursor=
GET    /api/v1/cases/{case_id}
POST   /api/v1/cases/{case_id}/assign
POST   /api/v1/cases/{case_id}/comments
POST   /api/v1/cases/{case_id}/resolution-proposals
POST   /api/v1/approvals/{approval_id}/decision
GET    /api/v1/cases/{case_id}/audit-events
GET    /api/v1/pilot-metrics
```

Alle schreibenden Aufrufe benötigen einen `Idempotency-Key`; Case-Änderungen zusätzlich
`If-Match` mit der aktuellen Version. Antworten enthalten `x-correlation-id` und
maschinenlesbare Fehlercodes.

## Sicherheitsparameter

- Originaldateien werden nie überschrieben oder gelöscht.
- Geldbeträge werden als Minderleinheiten gespeichert und maskiert dargestellt.
- KI erhält ausschließlich freigegebene, strukturierte Felder — kein Rohtext aus Dokumenten.
- KI-Ausgaben werden gegen ein Schema validiert; bei Problemen `status = "unavailable"`.
- Prompts/Regeln sind versioniert; jede Entscheidung ist auditierbar.
- Rückfrageentwürfe und Outbox-Einträge bleiben `not_sent`; Versand ist in diesem Piloten nicht implementiert.
- Outbox-Schreibzugriffe erfordern eine gesonderte `admin`-Freigabe und sind idempotent an einen Fingerprint gebunden.

> Hinweis: Dies ist kein Rechts-, Steuer- oder Sicherheitszertifikat. Vor produktivem
> Einsatz mit echten Kundendaten sind Freigaben, Hosting, Auftragsverarbeitung und
> Rollenmodelle mit qualifizierten Beratern zu klären.
