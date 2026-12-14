import {
  DEFAULT_LOCALE,
  defineCatalogs,
  interpolate,
  isSupportedLocale,
  parseLocale,
  type Locale,
  type MessageCatalog,
  type MessageParams,
  type SupportedLocale,
} from "./localization";
import { ErrorCode as ErrorCodeConst, type ErrorCode as ErrorCodeValue } from "./errors-code";

export { ErrorCode } from "./errors-code";

export const ERROR_CATALOGS = defineCatalogs({
  de: {
    "error.unauthorized": "Nicht angemeldet",
    "error.internal": "Interner Fehler",
    "error.idempotencyKeyRequired": "Idempotency-Key ist erforderlich",
    "error.ifMatchRequired": "If-Match mit der aktuellen Versionsnummer ist erforderlich",
    "error.invalidIfMatch": "Ungültige If-Match-Version",
    "error.invalidJson": "Ungültiger JSON-Request-Body",
    "error.rateLimited":
      "Zu viele Anfragen. Bitte in {retryAfterSeconds} Sekunden erneut versuchen.",
    "error.missingRole": "Fehlende Rolle: {role}",
    "error.invalidUuid": "Ungültige UUID: {value}",
    "error.invalidDecimal": "Ungültige Dezimalzahl: {raw}",
    "error.currencyMismatch": "Währungen stimmen nicht überein: {left} und {right}",
    "error.document.noFile": "Es wurde keine Datei übermittelt",
    "error.document.requiredFields": "supplierName, poNumber und grossTotal sind erforderlich",
    "error.document.empty": "Die Datei ist leer",
    "error.document.tooLarge": "Die Datei überschreitet die maximale Größe von {maxBytes} Bytes",
    "error.document.unsupportedMediaType":
      "Nur XML-Rechnungen und PDFs mit eingebettetem XML werden unterstützt",
    "error.document.invalidPdf": "Die Datei ist keine gültige PDF-Datei",
    "error.document.invalidCharacters": "Die Datei enthält ungültige Zeichen",
    "error.document.dangerousEntities": "DTDs und externe Entitäten sind nicht erlaubt",
    "error.document.notFound": "Dokument nicht gefunden",
    "error.invoice.notFound": "Rechnung nicht gefunden",
    "error.processing.originalNotFound": "Originaldatei nicht im Objektspeicher gefunden",
    "error.processing.integrityFailed": "Integritätsprüfung der Originaldatei fehlgeschlagen",
    "error.parser.unsupportedFormat": "Kein unterstütztes Rechnungsformat erkannt",
    "error.parser.noUblDocument": "Kein UBL-Invoice-Dokument gefunden",
    "error.parser.pdfWithoutStructuredData":
      "PDF ohne eingebettete strukturierte Rechnungsdaten (XML) werden nicht unterstützt",
    "error.validation.unknownRule": "Unbekannte Regel: {ruleId}",
    "error.case.notFound": "Fall nicht gefunden",
    "error.case.versionConflict": "Der Fall wurde zwischenzeitlich geändert",
    "error.case.unknownResolutionCode": "Unbekannter Auflösungscode",
    "error.assignment.invalidAssignee": "Ungültige Prüfer-ID",
    "error.assignment.assigneeRequired": "assigneeId ist erforderlich",
    "error.comment.invalidLength": "Kommentar muss zwischen 1 und 4000 Zeichen lang sein",
    "error.reason.required": "Eine Begründung ist erforderlich",
    "error.cursor.invalid": "Ungültiger Cursor",
    "error.finding.notFound": "Finding nicht gefunden",
    "error.job.notFound": "Job nicht gefunden",
    "error.job.notDeadLetter":
      "Nur fehlgeschlagene Jobs (Dead Letter) können erneut ausgeführt werden",
    "error.outbox.notFound": "Ausgangseintrag konnte nicht geladen werden",
    "error.proposal.kindRequired": "kind ist erforderlich",
    "error.proposal.unknownAction": "Unbekannte Aktion",
    "error.proposal.notFound": "Vorschlag nicht gefunden",
    "error.draft.invalidId": "Ungültige Entwurfs-ID",
    "error.draft.requiresApprovedDraft":
      "Es muss zuerst ein freigegebenen Rückfrageentwurf ausgewählt werden",
    "error.draft.approvalNotFound": "Keine Freigabe für den Rückfrageentwurf gefunden",
    "error.approval.invalidDecision": "Ungültige Freigabeentscheidung",
    "error.approval.decisionRequired": "decision muss 'approved' oder 'rejected' sein",
    "error.approval.notFound": "Freigabe nicht gefunden",
    "error.approval.alreadyDecided": "Freigabe wurde bereits entschieden",
    "error.approval.alreadyDecidedLong": "Diese Freigabe wurde bereits entschieden",
    "error.approval.expired": "Freigabe ist abgelaufen",
    "error.approval.notRevocable": "Nur offene Freigaben können widerrufen werden",
    "error.approval.stale": "Die Freigabe bezieht sich nicht mehr auf die aktuelle Aktion",
    "error.approval.selfApproval": "Die erstellende Person darf nicht selbst freigeben",
    "error.approval.policyVersionMismatch":
      "Die Freigabe wurde mit einer anderen Policy-Version erstellt",
    "error.action.policyDeniedPropose": "Aktion ist policy-seitig nicht erlaubt",
    "error.action.policyDeniedApprove": "Freigabe ist policy-seitig nicht erlaubt",
    "error.supplier.notFound": "Lieferant nicht gefunden",
    "error.supplier.nameRequired": "Ein Lieferantenname ist erforderlich",
    "error.supplier.trustedContactNotFound": "Vertrauenswürdiger Kontakt nicht gefunden",
    "error.supplier.trustedContactInactive": "Der vertrauenswürdige Kontakt ist nicht aktiv",
    "error.supplier.trustedContactNotPreExisting":
      "Der vertrauenswürdige Kontakt muss vor der Änderungsanfrage bestehen",
    "error.supplier.trustedContactFromRequest":
      "Kontaktdaten aus der Änderungsanfrage dürfen die Verifikation nicht belegen",
    "error.supplier.trustedContactChannelMismatch":
      "Der Kanal entspricht nicht dem hinterlegten Vertrauenskanal",
    "error.supplierChange.notFound": "Änderungsfall nicht gefunden",
    "error.supplierChange.versionConflict": "Der Änderungsfall wurde zwischenzeitlich geändert",
    "error.supplierChange.noFields": "Mindestens eine Feldänderung ist erforderlich",
    "error.supplierChange.duplicateField": "Ein Feld darf nur einmal geändert werden",
    "error.supplierChange.fieldUnchanged": "Keine Änderung für Feld {field}",
    "error.supplierChange.invalidStatus":
      "Der Fall ist im Status {status} für diese Aktion nicht zulässig",
    "error.supplierChange.selfVerification":
      "Die anfragende Person darf die Änderung nicht selbst verifizieren",
    "error.supplierChange.selfApproval":
      "Die anfragende Person darf die Änderung nicht selbst freigeben",
    "error.supplierChange.verifierCannotApprove":
      "Die verifizierende Person darf nicht gleichzeitig freigeben",
    "error.supplierChange.verificationRequired": "Eine dokumentierte Verifikation ist erforderlich",
    "error.supplierChange.verificationNotConfirmed": "Die Verifikation ist nicht bestätigt",
    "error.supplierChange.overrideNotAllowed":
      "Eine Freigabe ohne bestätigte Verifikation ist nicht zulässig",
    "error.supplierChange.approvalNotFound": "Freigabe nicht gefunden",
    "error.supplierChange.approvalAlreadyDecided": "Freigabe wurde bereits entschieden",
    "error.supplierChange.approvalExpired": "Freigabe ist abgelaufen",
    "error.supplierChange.approvalStale":
      "Die Freigabe bezieht sich nicht mehr auf die aktuelle Änderung",
    "error.supplierChange.applyNotApproved": "Die Änderung ist nicht freigegeben",
    "error.supplierChange.applyHashMismatch": "Freigabe und Änderungssatz stimmen nicht überein",
    "error.supplierChange.applyConflict": "Der Lieferant wurde seit der Anfrage geändert",
    "error.supplierChange.connectorFailed":
      "Die Lieferantenschnittstelle ist fehlgeschlagen oder hat nicht geantwortet",
    "error.supplierChange.reconcileNotNeeded": "Der Fall befindet sich nicht im Abgleichszustand",
    "error.supplierChange.reconcileMismatch":
      "Die autoritative Lieferantenakte weicht weiterhin ab",
    "error.supplierChange.invalidInput": "Ungültige Eingabe",
    "error.email.senderNotVerified":
      "Absenderdomain {senderDomain} ist für den E-Mail-Eingang nicht freigegeben",
    "error.email.senderNotAuthenticated": "Absender-Authentifizierung fehlgeschlagen ({reason})",
    "error.subsidiary.notFound": "Gesellschaft nicht gefunden",
    "error.subsidiary.notAuthorized": "Für diese Gesellschaft fehlt die Berechtigung",
    "error.payment.notFound": "Zahlungsvorschlag nicht gefunden",
    "error.payment.approvalNotFound": "Zahlungsfreigabe nicht gefunden",
    "error.payment.selfApproval": "Der Ersteller darf die Zahlung nicht selbst freigeben",
    "error.payment.staleApproval":
      "Die Freigabe bezieht sich nicht mehr auf den aktuellen Zahlungsvorschlag",
    "error.payment.notApproved": "Der Zahlungsvorschlag ist nicht freigegeben",
    "error.payment.invalidInvoice":
      "Rechnung {invoiceId} ist für einen Zahlungsvorschlag ungeeignet",
    "error.permit.invalid": "Ungültiger Ausführungsnachweis",
    "error.permit.tenantMismatch": "Der Nachweis gehört zu einem anderen Mandanten",
    "error.permit.requestMismatch": "Der Nachweis passt nicht zur Aktion",
    "error.permit.expired": "Der Nachweis ist abgelaufen",
    "error.permit.replayed": "Der Nachweis wurde bereits verwendet",
    "error.permit.adapterMissing": "Für diese Aktion ist kein Adapter registriert",
    "error.ai.modelDisabled": "Modellanbieter ist deaktiviert",
    "error.upload.failed": "Upload fehlgeschlagen",
    "error.unexpected": "Unerwarteter Fehler",
  },
  en: {
    "error.unauthorized": "Not signed in",
    "error.internal": "Internal error",
    "error.idempotencyKeyRequired": "Idempotency-Key is required",
    "error.ifMatchRequired": "If-Match with the current version is required",
    "error.invalidIfMatch": "Invalid If-Match version",
    "error.invalidJson": "Invalid JSON request body",
    "error.rateLimited": "Too many requests. Try again in {retryAfterSeconds} seconds.",
    "error.missingRole": "Missing role: {role}",
    "error.invalidUuid": "Invalid UUID: {value}",
    "error.invalidDecimal": "Invalid decimal value: {raw}",
    "error.currencyMismatch": "Currency mismatch: {left} and {right}",
    "error.document.noFile": "No file was provided",
    "error.document.requiredFields": "supplierName, poNumber and grossTotal are required",
    "error.document.empty": "The file is empty",
    "error.document.tooLarge": "The file exceeds the maximum size of {maxBytes} bytes",
    "error.document.unsupportedMediaType":
      "Only XML invoices and PDFs with embedded XML are supported",
    "error.document.invalidPdf": "The file is not a valid PDF",
    "error.document.invalidCharacters": "The file contains invalid characters",
    "error.document.dangerousEntities": "DTDs and external entities are not allowed",
    "error.document.notFound": "Document not found",
    "error.invoice.notFound": "Invoice not found",
    "error.processing.originalNotFound": "Original file not found in the object store",
    "error.processing.integrityFailed": "Integrity check of the original file failed",
    "error.parser.unsupportedFormat": "No supported invoice format detected",
    "error.parser.noUblDocument": "No UBL invoice document found",
    "error.parser.pdfWithoutStructuredData":
      "PDF without embedded structured invoice data (XML) is not supported",
    "error.validation.unknownRule": "Unknown rule: {ruleId}",
    "error.case.notFound": "Case not found",
    "error.case.versionConflict": "The case was changed in the meantime",
    "error.case.unknownResolutionCode": "Unknown resolution code",
    "error.assignment.invalidAssignee": "Invalid reviewer ID",
    "error.assignment.assigneeRequired": "assigneeId is required",
    "error.comment.invalidLength": "Comment must be between 1 and 4000 characters long",
    "error.reason.required": "A reason is required",
    "error.cursor.invalid": "Invalid cursor",
    "error.finding.notFound": "Finding not found",
    "error.job.notFound": "Job not found",
    "error.job.notDeadLetter": "Only dead-letter jobs can be retried",
    "error.outbox.notFound": "Outbox entry could not be loaded",
    "error.proposal.kindRequired": "kind is required",
    "error.proposal.unknownAction": "Unknown action",
    "error.proposal.notFound": "Proposal not found",
    "error.draft.invalidId": "Invalid draft ID",
    "error.draft.requiresApprovedDraft": "An approved clarification draft must be selected first",
    "error.draft.approvalNotFound": "No approval found for the clarification draft",
    "error.approval.invalidDecision": "Invalid approval decision",
    "error.approval.decisionRequired": "decision must be 'approved' or 'rejected'",
    "error.approval.notFound": "Approval not found",
    "error.approval.alreadyDecided": "Approval has already been decided",
    "error.approval.alreadyDecidedLong": "This approval has already been decided",
    "error.approval.expired": "Approval has expired",
    "error.approval.notRevocable": "Only pending approvals can be revoked",
    "error.approval.stale": "The approval no longer refers to the current action",
    "error.approval.selfApproval": "The creator may not approve their own proposal",
    "error.approval.policyVersionMismatch":
      "The approval was created with a different policy version",
    "error.action.policyDeniedPropose": "Action is not allowed by policy",
    "error.action.policyDeniedApprove": "Approval is not allowed by policy",
    "error.supplier.notFound": "Supplier not found",
    "error.supplier.nameRequired": "A supplier name is required",
    "error.supplier.trustedContactNotFound": "Trusted contact not found",
    "error.supplier.trustedContactInactive": "The trusted contact is not active",
    "error.supplier.trustedContactNotPreExisting":
      "The trusted contact must exist before the change request",
    "error.supplier.trustedContactFromRequest":
      "Contact details from the change request cannot support verification",
    "error.supplier.trustedContactChannelMismatch":
      "The channel does not match the stored trusted route",
    "error.supplierChange.notFound": "Supplier change case not found",
    "error.supplierChange.versionConflict": "The supplier change case was changed in the meantime",
    "error.supplierChange.noFields": "At least one field change is required",
    "error.supplierChange.duplicateField": "A field may only be changed once",
    "error.supplierChange.fieldUnchanged": "No change for field {field}",
    "error.supplierChange.invalidStatus": "The case cannot perform this action in status {status}",
    "error.supplierChange.selfVerification": "The requester may not verify the change themselves",
    "error.supplierChange.selfApproval": "The requester may not approve the change themselves",
    "error.supplierChange.verifierCannotApprove":
      "The verifying person may not also approve the change",
    "error.supplierChange.verificationRequired": "A documented verification is required",
    "error.supplierChange.verificationNotConfirmed": "The verification is not confirmed",
    "error.supplierChange.overrideNotAllowed":
      "Approval without a confirmed verification is not allowed",
    "error.supplierChange.approvalNotFound": "Approval not found",
    "error.supplierChange.approvalAlreadyDecided": "Approval has already been decided",
    "error.supplierChange.approvalExpired": "Approval has expired",
    "error.supplierChange.approvalStale": "The approval no longer refers to the current change",
    "error.supplierChange.applyNotApproved": "The change has not been approved",
    "error.supplierChange.applyHashMismatch": "Approval and change set do not match",
    "error.supplierChange.applyConflict": "The supplier was changed since the request",
    "error.supplierChange.connectorFailed": "The supplier connector failed or did not respond",
    "error.supplierChange.reconcileNotNeeded": "The case is not in a reconciliation state",
    "error.supplierChange.reconcileMismatch": "The authoritative supplier record still differs",
    "error.supplierChange.invalidInput": "Invalid input",
    "error.email.senderNotVerified": "Sender domain {senderDomain} is not allowed for email intake",
    "error.email.senderNotAuthenticated": "Sender authentication failed ({reason})",
    "error.subsidiary.notFound": "Subsidiary not found",
    "error.subsidiary.notAuthorized": "Not authorized for this subsidiary",
    "error.payment.notFound": "Payment proposal not found",
    "error.payment.approvalNotFound": "Payment approval not found",
    "error.payment.selfApproval": "The creator may not approve the payment",
    "error.payment.staleApproval": "The approval no longer refers to the current payment proposal",
    "error.payment.notApproved": "The payment proposal is not approved",
    "error.payment.invalidInvoice": "Invoice {invoiceId} is not suitable for a payment proposal",
    "error.permit.invalid": "Invalid execution permit",
    "error.permit.tenantMismatch": "The permit belongs to another tenant",
    "error.permit.requestMismatch": "The permit does not match the action",
    "error.permit.expired": "The permit has expired",
    "error.permit.replayed": "The permit has already been used",
    "error.permit.adapterMissing": "No adapter is registered for this action",
    "error.ai.modelDisabled": "Model provider is disabled",
    "error.upload.failed": "Upload failed",
    "error.unexpected": "Unexpected error",
  },
  fr: {
    "error.unauthorized": "Non connecté",
    "error.internal": "Erreur interne",
    "error.idempotencyKeyRequired": "Idempotency-Key est requis",
    "error.ifMatchRequired": "If-Match avec la version actuelle est requis",
    "error.invalidIfMatch": "Version If-Match invalide",
    "error.invalidJson": "Corps de requête JSON invalide",
    "error.rateLimited": "Trop de requêtes. Réessayez dans {retryAfterSeconds} secondes.",
    "error.missingRole": "Rôle manquant : {role}",
    "error.invalidUuid": "UUID invalide : {value}",
    "error.invalidDecimal": "Valeur décimale invalide : {raw}",
    "error.currencyMismatch": "Devises différentes : {left} et {right}",
    "error.document.noFile": "Aucun fichier n'a été fourni",
    "error.document.requiredFields": "supplierName, poNumber et grossTotal sont requis",
    "error.document.empty": "Le fichier est vide",
    "error.document.tooLarge": "Le fichier dépasse la taille maximale de {maxBytes} octets",
    "error.document.unsupportedMediaType":
      "Seules les factures XML et les PDF avec XML intégré sont pris en charge",
    "error.document.invalidPdf": "Le fichier n'est pas un PDF valide",
    "error.document.invalidCharacters": "Le fichier contient des caractères invalides",
    "error.document.dangerousEntities": "Les DTD et entités externes ne sont pas autorisées",
    "error.document.notFound": "Document introuvable",
    "error.invoice.notFound": "Facture introuvable",
    "error.processing.originalNotFound": "Fichier original introuvable dans le stockage",
    "error.processing.integrityFailed": "La vérification d'intégrité du fichier original a échoué",
    "error.parser.unsupportedFormat": "Aucun format de facture pris en charge détecté",
    "error.parser.noUblDocument": "Aucun document de facture UBL trouvé",
    "error.parser.pdfWithoutStructuredData":
      "Les PDF sans données de facture structurées intégrées (XML) ne sont pas pris en charge",
    "error.validation.unknownRule": "Règle inconnue : {ruleId}",
    "error.case.notFound": "Dossier introuvable",
    "error.case.versionConflict": "Le dossier a été modifié entre-temps",
    "error.case.unknownResolutionCode": "Code de résolution inconnu",
    "error.assignment.invalidAssignee": "Identifiant de contrôleur invalide",
    "error.assignment.assigneeRequired": "assigneeId est requis",
    "error.comment.invalidLength": "Le commentaire doit contenir entre 1 et 4000 caractères",
    "error.reason.required": "Un motif est requis",
    "error.cursor.invalid": "Curseur invalide",
    "error.finding.notFound": "Constat introuvable",
    "error.job.notFound": "Tâche introuvable",
    "error.job.notDeadLetter": "Seules les tâches en échec définitif peuvent être relancées",
    "error.outbox.notFound": "Entrée de la boîte de sortie introuvable",
    "error.proposal.kindRequired": "kind est requis",
    "error.proposal.unknownAction": "Action inconnue",
    "error.proposal.notFound": "Proposition introuvable",
    "error.draft.invalidId": "Identifiant de brouillon invalide",
    "error.draft.requiresApprovedDraft":
      "Un brouillon de demande de clarification approuvé doit d'abord être sélectionné",
    "error.draft.approvalNotFound": "Aucune approbation trouvée pour le brouillon de clarification",
    "error.approval.invalidDecision": "Décision d'approbation invalide",
    "error.approval.decisionRequired": "decision doit être 'approved' ou 'rejected'",
    "error.approval.notFound": "Approbation introuvable",
    "error.approval.alreadyDecided": "L'approbation a déjà été décidée",
    "error.approval.alreadyDecidedLong": "Cette approbation a déjà été décidée",
    "error.approval.expired": "L'approbation a expiré",
    "error.approval.notRevocable": "Seules les validations en attente peuvent être révoquées",
    "error.approval.stale": "L'approbation ne correspond plus à l'action actuelle",
    "error.approval.selfApproval": "Le créateur ne peut pas approuver sa propre proposition",
    "error.approval.policyVersionMismatch":
      "L'approbation a été créée avec une autre version de la politique",
    "error.action.policyDeniedPropose": "Action non autorisée par la politique",
    "error.action.policyDeniedApprove": "Approbation non autorisée par la politique",
    "error.supplier.notFound": "Fournisseur introuvable",
    "error.supplier.nameRequired": "Un nom de fournisseur est requis",
    "error.supplier.trustedContactNotFound": "Contact de confiance introuvable",
    "error.supplier.trustedContactInactive": "Le contact de confiance n'est pas actif",
    "error.supplier.trustedContactNotPreExisting":
      "Le contact de confiance doit exister avant la demande de modification",
    "error.supplier.trustedContactFromRequest":
      "Les coordonnées issues de la demande ne peuvent pas fonder la vérification",
    "error.supplier.trustedContactChannelMismatch":
      "Le canal ne correspond pas au canal de confiance enregistré",
    "error.supplierChange.notFound": "Dossier de modification fournisseur introuvable",
    "error.supplierChange.versionConflict": "Le dossier a été modifié entre-temps",
    "error.supplierChange.noFields": "Au moins une modification de champ est requise",
    "error.supplierChange.duplicateField": "Un champ ne peut être modifié qu'une fois",
    "error.supplierChange.fieldUnchanged": "Aucune modification pour le champ {field}",
    "error.supplierChange.invalidStatus":
      "Le dossier ne permet pas cette action au statut {status}",
    "error.supplierChange.selfVerification":
      "La personne demandeuse ne peut pas vérifier elle-même la modification",
    "error.supplierChange.selfApproval":
      "La personne demandeuse ne peut pas approuver elle-même la modification",
    "error.supplierChange.verifierCannotApprove":
      "La personne vérificatrice ne peut pas approuver en même temps",
    "error.supplierChange.verificationRequired": "Une vérification documentée est requise",
    "error.supplierChange.verificationNotConfirmed": "La vérification n'est pas confirmée",
    "error.supplierChange.overrideNotAllowed":
      "Une approbation sans vérification confirmée n'est pas autorisée",
    "error.supplierChange.approvalNotFound": "Approbation introuvable",
    "error.supplierChange.approvalAlreadyDecided": "L'approbation a déjà été décidée",
    "error.supplierChange.approvalExpired": "L'approbation a expiré",
    "error.supplierChange.approvalStale":
      "L'approbation ne correspond plus à la modification actuelle",
    "error.supplierChange.applyNotApproved": "La modification n'est pas approuvée",
    "error.supplierChange.applyHashMismatch": "L'approbation et le jeu de modifications diffèrent",
    "error.supplierChange.applyConflict": "Le fournisseur a été modifié depuis la demande",
    "error.supplierChange.connectorFailed": "Le connecteur fournisseur a échoué ou n'a pas répondu",
    "error.supplierChange.reconcileNotNeeded":
      "Le dossier n'est pas dans un état de réconciliation",
    "error.supplierChange.reconcileMismatch": "La fiche fournisseur faisant foi diffère toujours",
    "error.supplierChange.invalidInput": "Entrée invalide",
    "error.email.senderNotVerified":
      "Le domaine expéditeur {senderDomain} n'est pas autorisé pour l'entrée e-mail",
    "error.email.senderNotAuthenticated": "Échec de l'authentification de l'expéditeur ({reason})",
    "error.subsidiary.notFound": "Filiale introuvable",
    "error.subsidiary.notAuthorized": "Non autorisé pour cette filiale",
    "error.payment.notFound": "Proposition de paiement introuvable",
    "error.payment.approvalNotFound": "Approbation de paiement introuvable",
    "error.payment.selfApproval": "Le créateur ne peut pas approuver le paiement",
    "error.payment.staleApproval": "L'approbation ne correspond plus à la proposition actuelle",
    "error.payment.notApproved": "La proposition de paiement n'est pas approuvée",
    "error.payment.invalidInvoice":
      "La facture {invoiceId} ne convient pas à une proposition de paiement",
    "error.permit.invalid": "Attestation d'exécution invalide",
    "error.permit.tenantMismatch": "L'attestation appartient à un autre locataire",
    "error.permit.requestMismatch": "L'attestation ne correspond pas à l'action",
    "error.permit.expired": "L'attestation a expiré",
    "error.permit.replayed": "L'attestation a déjà été utilisée",
    "error.permit.adapterMissing": "Aucun adaptateur n'est enregistré pour cette action",
    "error.ai.modelDisabled": "Le fournisseur de modèle est désactivé",
    "error.upload.failed": "Échec du téléversement",
    "error.unexpected": "Erreur inattendue",
  },
} satisfies Record<SupportedLocale, MessageCatalog<string>>);

export type ErrorKey = keyof (typeof ERROR_CATALOGS)["de"];

export function translateError(
  key: ErrorKey,
  params: MessageParams = {},
  locale: Locale = DEFAULT_LOCALE,
): string {
  const selected = parseLocale(locale);
  const catalog = isSupportedLocale(selected) ? ERROR_CATALOGS[selected] : ERROR_CATALOGS.de;
  const template = catalog[key] ?? ERROR_CATALOGS.de[key] ?? String(key);
  return interpolate(template, params);
}

function localizedDetails(
  key: ErrorKey,
  params: MessageParams,
  details: Record<string, unknown>,
): Record<string, unknown> {
  return { ...details, messageKey: key, messageParams: params };
}

export class AppError extends Error {
  readonly code: ErrorCodeValue;
  readonly status: number;
  readonly details: Record<string, unknown>;

  constructor(
    code: ErrorCodeValue,
    status: number,
    message: string,
    details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

function localizedError(
  code: ErrorCodeValue,
  status: number,
  key: ErrorKey,
  params: MessageParams = {},
  details: Record<string, unknown> = {},
  locale: Locale = DEFAULT_LOCALE,
): AppError {
  return new AppError(
    code,
    status,
    translateError(key, params, locale),
    localizedDetails(key, params, details),
  );
}

export const appError = (
  code: ErrorCodeValue,
  status: number,
  key: ErrorKey,
  params?: MessageParams,
  details?: Record<string, unknown>,
  locale?: Locale,
) => localizedError(code, status, key, params, details, locale);

export const badRequest = (message: string, details?: Record<string, unknown>) =>
  new AppError(ErrorCodeConst.BAD_REQUEST, 400, message, details);
export const notFound = (message: string, details?: Record<string, unknown>) =>
  new AppError(ErrorCodeConst.NOT_FOUND, 404, message, details);
export const unauthorized = (message: string, details?: Record<string, unknown>) =>
  new AppError(ErrorCodeConst.UNAUTHORIZED, 401, message, details);
export const forbidden = (message: string, details?: Record<string, unknown>) =>
  new AppError(ErrorCodeConst.FORBIDDEN, 403, message, details);
export const versionConflict = (message: string, details?: Record<string, unknown>) =>
  new AppError(ErrorCodeConst.VERSION_CONFLICT, 409, message, details);

export const badRequestError = (
  key: ErrorKey,
  params?: MessageParams,
  details?: Record<string, unknown>,
  locale?: Locale,
) => localizedError(ErrorCodeConst.BAD_REQUEST, 400, key, params, details, locale);
export const notFoundError = (
  key: ErrorKey,
  params?: MessageParams,
  details?: Record<string, unknown>,
  locale?: Locale,
) => localizedError(ErrorCodeConst.NOT_FOUND, 404, key, params, details, locale);
export const unauthorizedError = (
  key: ErrorKey,
  params?: MessageParams,
  details?: Record<string, unknown>,
  locale?: Locale,
) => localizedError(ErrorCodeConst.UNAUTHORIZED, 401, key, params, details, locale);
export const forbiddenError = (
  key: ErrorKey,
  params?: MessageParams,
  details?: Record<string, unknown>,
  locale?: Locale,
) => localizedError(ErrorCodeConst.FORBIDDEN, 403, key, params, details, locale);
export const versionConflictError = (
  key: ErrorKey,
  params?: MessageParams,
  details?: Record<string, unknown>,
  locale?: Locale,
) => localizedError(ErrorCodeConst.VERSION_CONFLICT, 409, key, params, details, locale);

export function localizeError(error: AppError, locale: Locale): string {
  const key = error.details.messageKey;
  if (typeof key !== "string" || !(key in ERROR_CATALOGS.de)) return error.message;
  const params = (error.details.messageParams ?? {}) as MessageParams;
  return translateError(key as ErrorKey, params, locale);
}
