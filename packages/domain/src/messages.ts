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

export const MESSAGE_CATALOGS = defineCatalogs({
  de: {
    "finding.requiredFieldsMissing": "Pflichtfelder fehlen: {fields}",
    "finding.invalidDate": "Ungültiges Datum ({field}): {value}",
    "finding.dueDateBeforeIssueDate": "Das Fälligkeitsdatum liegt vor dem Ausstellungsdatum.",
    "finding.unsupportedCurrency": "Nicht unterstützte Währung: {currency}",
    "finding.lineAmountMismatch":
      "Positionsbetrag weicht ab: erwartet {expected} {currency}, angegeben {actual} {currency} (Position {lineId}).",
    "finding.netTotalMismatch":
      "Nettosumme weicht ab: erwartet {expected}, angegeben {actual} {currency}.",
    "finding.taxTotalMismatch":
      "Steuerbetrag weicht ab: erwartet {expected}, angegeben {actual} {currency}.",
    "finding.taxTotalMissing": "Steuerbetrag ist nicht angegeben.",
    "finding.grossTotalMismatch":
      "Bruttosumme weicht ab: erwartet {expected} = {net} + {tax}, angegeben {actual} {currency}.",
    "finding.invoiceNumberSuspicious": "Ungewöhnliche Rechnungsnummer: {value}",
    "finding.possibleDuplicate":
      "Mögliche Dublette: Rechnungsnummer {invoiceNumber} ist bereits {count}x erfasst.",
    "finding.purchaseOrderMismatch": "Abweichung zur Bestellung {poNumber}: {differingFields}.",
    "finding.purchaseOrderNotFound": "Bestellung {poNumber} wurde nicht gefunden.",
    "finding.purchaseOrderMatched": "Bestellung {poNumber} stimmt mit der Rechnung überein.",
    "finding.noPurchaseOrder": "Keine Bestellung zugeordnet.",
    "finding.noPurchaseOrderReference": "Die Rechnung enthält keine Bestellreferenz.",
  },
  en: {
    "finding.requiredFieldsMissing": "Required fields missing: {fields}",
    "finding.invalidDate": "Invalid date ({field}): {value}",
    "finding.dueDateBeforeIssueDate": "The due date is before the issue date.",
    "finding.unsupportedCurrency": "Unsupported currency: {currency}",
    "finding.lineAmountMismatch":
      "Line amount mismatch: expected {expected} {currency}, found {actual} {currency} (line {lineId}).",
    "finding.netTotalMismatch":
      "Net total mismatch: expected {expected}, found {actual} {currency}.",
    "finding.taxTotalMismatch":
      "Tax total mismatch: expected {expected}, found {actual} {currency}.",
    "finding.taxTotalMissing": "Tax amount is missing.",
    "finding.grossTotalMismatch":
      "Gross total mismatch: expected {expected} = {net} + {tax}, found {actual} {currency}.",
    "finding.invoiceNumberSuspicious": "Unusual invoice number: {value}",
    "finding.possibleDuplicate":
      "Possible duplicate: invoice number {invoiceNumber} has already been recorded {count} times.",
    "finding.purchaseOrderMismatch": "Purchase order {poNumber} mismatch: {differingFields}.",
    "finding.purchaseOrderNotFound": "Purchase order {poNumber} was not found.",
    "finding.purchaseOrderMatched": "Purchase order {poNumber} matches the invoice.",
    "finding.noPurchaseOrder": "No purchase order assigned.",
    "finding.noPurchaseOrderReference": "The invoice contains no purchase order reference.",
  },
  fr: {
    "finding.requiredFieldsMissing": "Champs obligatoires manquants : {fields}",
    "finding.invalidDate": "Date invalide ({field}) : {value}",
    "finding.dueDateBeforeIssueDate": "La date d'échéance est antérieure à la date d'émission.",
    "finding.unsupportedCurrency": "Devise non prise en charge : {currency}",
    "finding.lineAmountMismatch":
      "Montant de ligne incorrect : attendu {expected} {currency}, indiqué {actual} {currency} (ligne {lineId}).",
    "finding.netTotalMismatch":
      "Total net incorrect : attendu {expected}, indiqué {actual} {currency}.",
    "finding.taxTotalMismatch":
      "Total de taxe incorrect : attendu {expected}, indiqué {actual} {currency}.",
    "finding.taxTotalMissing": "Le montant de la taxe est absent.",
    "finding.grossTotalMismatch":
      "Total brut incorrect : attendu {expected} = {net} + {tax}, indiqué {actual} {currency}.",
    "finding.invoiceNumberSuspicious": "Numéro de facture inhabituel : {value}",
    "finding.possibleDuplicate":
      "Doublon possible : le numéro de facture {invoiceNumber} a déjà été enregistré {count} fois.",
    "finding.purchaseOrderMismatch": "Écart avec la commande {poNumber} : {differingFields}.",
    "finding.purchaseOrderNotFound": "Commande {poNumber} introuvable.",
    "finding.purchaseOrderMatched": "La commande {poNumber} correspond à la facture.",
    "finding.noPurchaseOrder": "Aucune commande associée.",
    "finding.noPurchaseOrderReference": "La facture ne contient aucune référence de commande.",
  },
} satisfies Record<SupportedLocale, MessageCatalog<string>>);

export type MessageKey = keyof (typeof MESSAGE_CATALOGS)["de"];

const LABEL_CATALOGS = defineCatalogs({
  de: {
    "label.severity.info": "Hinweis",
    "label.severity.warning": "Warnung",
    "label.severity.error": "Fehler",
    "label.category.format": "Format",
    "label.category.arithmetic": "Beträge",
    "label.category.identity": "Identität",
    "label.category.duplicate": "Dublette",
    "label.category.matching": "Abgleich",
    "label.category.policy": "Richtlinie",
    "label.caseStatus.new": "Neu",
    "label.caseStatus.in_review": "In Prüfung",
    "label.caseStatus.waiting_external": "Wartet auf Rückmeldung",
    "label.caseStatus.resolved": "Gelöst",
    "label.caseStatus.rejected": "Abgelehnt",
    "label.caseStatus.reopened": "Wieder geöffnet",
    "label.supplierChangeStatus.new": "Neu",
    "label.supplierChangeStatus.verification_required": "Verifikation erforderlich",
    "label.supplierChangeStatus.awaiting_approval": "Wartet auf Freigabe",
    "label.supplierChangeStatus.approved": "Freigegeben",
    "label.supplierChangeStatus.rejected": "Abgelehnt",
    "label.supplierChangeStatus.applying": "Wird angewendet",
    "label.supplierChangeStatus.applied": "Angewendet",
    "label.supplierChangeStatus.uncertain": "Unklar",
    "label.supplierChangeStatus.cancelled": "Abgebrochen",
    "label.verificationChannel.phone": "Telefon (hinterlegter Kontakt)",
    "label.verificationChannel.secure_portal": "Sicheres Portal",
    "label.verificationChannel.other_approved": "Anderer freigegebener Kanal",
    "label.verificationOutcome.confirmed": "Bestätigt",
    "label.verificationOutcome.denied": "Verneint",
    "label.verificationOutcome.no_answer": "Keine Antwort",
    "label.verificationOutcome.inconclusive": "Nicht eindeutig",
    "label.supplierChangeDecision.approved": "Freigegeben",
    "label.supplierChangeDecision.rejected": "Abgelehnt",
    "label.supplierChangeDecision.needs_more_evidence": "Weitere Belege erforderlich",
    "label.supplierField.legalName": "Firmenname",
    "label.supplierField.contactEmail": "Kontakt-E-Mail",
    "label.supplierField.contactPhone": "Kontakttelefon",
    "label.supplierField.addressLine": "Adresse",
    "label.supplierField.bankAccountIban": "IBAN",
    "label.supplierField.bankAccountBic": "BIC",
    "label.supplierChangeRisk.new_supplier": "Neuer Lieferant",
    "label.supplierChangeRisk.payment_destination_change": "Zahlungsziel geändert",
    "label.supplierChangeRisk.legal_identity_change": "Rechtliche Identität geändert",
    "label.supplierChangeRisk.contact_change": "Kontaktdaten geändert",
    "label.supplierChangeRisk.address_change": "Adresse geändert",
  },
  en: {
    "label.severity.info": "Note",
    "label.severity.warning": "Warning",
    "label.severity.error": "Error",
    "label.category.format": "Format",
    "label.category.arithmetic": "Amounts",
    "label.category.identity": "Identity",
    "label.category.duplicate": "Duplicate",
    "label.category.matching": "Matching",
    "label.category.policy": "Policy",
    "label.caseStatus.new": "New",
    "label.caseStatus.in_review": "In review",
    "label.caseStatus.waiting_external": "Awaiting response",
    "label.caseStatus.resolved": "Resolved",
    "label.caseStatus.rejected": "Rejected",
    "label.caseStatus.reopened": "Reopened",
    "label.supplierChangeStatus.new": "New",
    "label.supplierChangeStatus.verification_required": "Verification required",
    "label.supplierChangeStatus.awaiting_approval": "Awaiting approval",
    "label.supplierChangeStatus.approved": "Approved",
    "label.supplierChangeStatus.rejected": "Rejected",
    "label.supplierChangeStatus.applying": "Applying",
    "label.supplierChangeStatus.applied": "Applied",
    "label.supplierChangeStatus.uncertain": "Uncertain",
    "label.supplierChangeStatus.cancelled": "Cancelled",
    "label.verificationChannel.phone": "Phone (stored contact)",
    "label.verificationChannel.secure_portal": "Secure portal",
    "label.verificationChannel.other_approved": "Other approved channel",
    "label.verificationOutcome.confirmed": "Confirmed",
    "label.verificationOutcome.denied": "Denied",
    "label.verificationOutcome.no_answer": "No answer",
    "label.verificationOutcome.inconclusive": "Inconclusive",
    "label.supplierChangeDecision.approved": "Approved",
    "label.supplierChangeDecision.rejected": "Rejected",
    "label.supplierChangeDecision.needs_more_evidence": "More evidence required",
    "label.supplierField.legalName": "Legal name",
    "label.supplierField.contactEmail": "Contact email",
    "label.supplierField.contactPhone": "Contact phone",
    "label.supplierField.addressLine": "Address",
    "label.supplierField.bankAccountIban": "IBAN",
    "label.supplierField.bankAccountBic": "BIC",
    "label.supplierChangeRisk.new_supplier": "New supplier",
    "label.supplierChangeRisk.payment_destination_change": "Payment destination changed",
    "label.supplierChangeRisk.legal_identity_change": "Legal identity changed",
    "label.supplierChangeRisk.contact_change": "Contact details changed",
    "label.supplierChangeRisk.address_change": "Address changed",
  },
  fr: {
    "label.severity.info": "Remarque",
    "label.severity.warning": "Avertissement",
    "label.severity.error": "Erreur",
    "label.category.format": "Format",
    "label.category.arithmetic": "Montants",
    "label.category.identity": "Identité",
    "label.category.duplicate": "Doublon",
    "label.category.matching": "Correspondance",
    "label.category.policy": "Règle",
    "label.caseStatus.new": "Nouveau",
    "label.caseStatus.in_review": "En révision",
    "label.caseStatus.waiting_external": "En attente de réponse",
    "label.caseStatus.resolved": "Résolu",
    "label.caseStatus.rejected": "Rejeté",
    "label.caseStatus.reopened": "Rouvert",
    "label.supplierChangeStatus.new": "Nouveau",
    "label.supplierChangeStatus.verification_required": "Vérification requise",
    "label.supplierChangeStatus.awaiting_approval": "En attente d'approbation",
    "label.supplierChangeStatus.approved": "Approuvé",
    "label.supplierChangeStatus.rejected": "Rejeté",
    "label.supplierChangeStatus.applying": "Application en cours",
    "label.supplierChangeStatus.applied": "Appliqué",
    "label.supplierChangeStatus.uncertain": "Incertain",
    "label.supplierChangeStatus.cancelled": "Annulé",
    "label.verificationChannel.phone": "Téléphone (contact enregistré)",
    "label.verificationChannel.secure_portal": "Portail sécurisé",
    "label.verificationChannel.other_approved": "Autre canal approuvé",
    "label.verificationOutcome.confirmed": "Confirmé",
    "label.verificationOutcome.denied": "Refusé",
    "label.verificationOutcome.no_answer": "Sans réponse",
    "label.verificationOutcome.inconclusive": "Non concluant",
    "label.supplierChangeDecision.approved": "Approuvé",
    "label.supplierChangeDecision.rejected": "Rejeté",
    "label.supplierChangeDecision.needs_more_evidence": "Preuves supplémentaires requises",
    "label.supplierField.legalName": "Raison sociale",
    "label.supplierField.contactEmail": "E-mail de contact",
    "label.supplierField.contactPhone": "Téléphone de contact",
    "label.supplierField.addressLine": "Adresse",
    "label.supplierField.bankAccountIban": "IBAN",
    "label.supplierField.bankAccountBic": "BIC",
    "label.supplierChangeRisk.new_supplier": "Nouveau fournisseur",
    "label.supplierChangeRisk.payment_destination_change": "Destination de paiement modifiée",
    "label.supplierChangeRisk.legal_identity_change": "Identité juridique modifiée",
    "label.supplierChangeRisk.contact_change": "Coordonnées modifiées",
    "label.supplierChangeRisk.address_change": "Adresse modifiée",
  },
} satisfies Record<SupportedLocale, MessageCatalog<string>>);

export type LabelKey = keyof (typeof LABEL_CATALOGS)["de"];

export function formatMessage(
  messageKey: string,
  params: MessageParams = {},
  locale: Locale = DEFAULT_LOCALE,
): string {
  const selected = parseLocale(locale);
  const catalog = isSupportedLocale(selected) ? MESSAGE_CATALOGS[selected] : MESSAGE_CATALOGS.de;
  const template =
    catalog[messageKey as MessageKey] ??
    MESSAGE_CATALOGS.de[messageKey as MessageKey] ??
    messageKey;
  return interpolate(template, params);
}

export function formatLabel(key: LabelKey, locale: Locale = DEFAULT_LOCALE): string {
  const selected = parseLocale(locale);
  return isSupportedLocale(selected) ? LABEL_CATALOGS[selected][key] : LABEL_CATALOGS.de[key];
}

export function getLabels(locale: Locale = DEFAULT_LOCALE) {
  return {
    severity: {
      info: formatLabel("label.severity.info", locale),
      warning: formatLabel("label.severity.warning", locale),
      error: formatLabel("label.severity.error", locale),
    },
    category: {
      format: formatLabel("label.category.format", locale),
      arithmetic: formatLabel("label.category.arithmetic", locale),
      identity: formatLabel("label.category.identity", locale),
      duplicate: formatLabel("label.category.duplicate", locale),
      matching: formatLabel("label.category.matching", locale),
      policy: formatLabel("label.category.policy", locale),
    },
    caseStatus: {
      new: formatLabel("label.caseStatus.new", locale),
      in_review: formatLabel("label.caseStatus.in_review", locale),
      waiting_external: formatLabel("label.caseStatus.waiting_external", locale),
      resolved: formatLabel("label.caseStatus.resolved", locale),
      rejected: formatLabel("label.caseStatus.rejected", locale),
      reopened: formatLabel("label.caseStatus.reopened", locale),
    },
    supplierChangeStatus: {
      new: formatLabel("label.supplierChangeStatus.new", locale),
      verification_required: formatLabel(
        "label.supplierChangeStatus.verification_required",
        locale,
      ),
      awaiting_approval: formatLabel("label.supplierChangeStatus.awaiting_approval", locale),
      approved: formatLabel("label.supplierChangeStatus.approved", locale),
      rejected: formatLabel("label.supplierChangeStatus.rejected", locale),
      applying: formatLabel("label.supplierChangeStatus.applying", locale),
      applied: formatLabel("label.supplierChangeStatus.applied", locale),
      uncertain: formatLabel("label.supplierChangeStatus.uncertain", locale),
      cancelled: formatLabel("label.supplierChangeStatus.cancelled", locale),
    },
    verificationChannel: {
      phone: formatLabel("label.verificationChannel.phone", locale),
      secure_portal: formatLabel("label.verificationChannel.secure_portal", locale),
      other_approved: formatLabel("label.verificationChannel.other_approved", locale),
    },
    verificationOutcome: {
      confirmed: formatLabel("label.verificationOutcome.confirmed", locale),
      denied: formatLabel("label.verificationOutcome.denied", locale),
      no_answer: formatLabel("label.verificationOutcome.no_answer", locale),
      inconclusive: formatLabel("label.verificationOutcome.inconclusive", locale),
    },
    supplierChangeDecision: {
      approved: formatLabel("label.supplierChangeDecision.approved", locale),
      rejected: formatLabel("label.supplierChangeDecision.rejected", locale),
      needs_more_evidence: formatLabel("label.supplierChangeDecision.needs_more_evidence", locale),
    },
    supplierField: {
      legalName: formatLabel("label.supplierField.legalName", locale),
      contactEmail: formatLabel("label.supplierField.contactEmail", locale),
      contactPhone: formatLabel("label.supplierField.contactPhone", locale),
      addressLine: formatLabel("label.supplierField.addressLine", locale),
      bankAccountIban: formatLabel("label.supplierField.bankAccountIban", locale),
      bankAccountBic: formatLabel("label.supplierField.bankAccountBic", locale),
    },
    supplierChangeRisk: {
      new_supplier: formatLabel("label.supplierChangeRisk.new_supplier", locale),
      payment_destination_change: formatLabel(
        "label.supplierChangeRisk.payment_destination_change",
        locale,
      ),
      legal_identity_change: formatLabel("label.supplierChangeRisk.legal_identity_change", locale),
      contact_change: formatLabel("label.supplierChangeRisk.contact_change", locale),
      address_change: formatLabel("label.supplierChangeRisk.address_change", locale),
    },
  };
}

export const MESSAGE_TEMPLATES: Readonly<Record<string, string>> = Object.freeze(
  MESSAGE_CATALOGS.de as Readonly<Record<string, string>>,
);

export const SEVERITY_LABELS: Readonly<Record<string, string>> = Object.freeze(
  getLabels(DEFAULT_LOCALE).severity as Readonly<Record<string, string>>,
);

export const CATEGORY_LABELS: Readonly<Record<string, string>> = Object.freeze(
  getLabels(DEFAULT_LOCALE).category as Readonly<Record<string, string>>,
);

export const CASE_STATUS_LABELS: Readonly<Record<string, string>> = Object.freeze(
  getLabels(DEFAULT_LOCALE).caseStatus as Readonly<Record<string, string>>,
);
