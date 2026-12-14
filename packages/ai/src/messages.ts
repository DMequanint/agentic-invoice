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
} from "@invoice/domain";

export const AI_MESSAGE_CATALOGS = defineCatalogs({
  de: {
    "ai.summary.invoice": "Rechnung {invoiceNumber}",
    "ai.summary.invoiceWithoutNumber": "Rechnung ohne Rechnungsnummer",
    "ai.summary.supplier": "von {supplierName}",
    "ai.summary.total": "über {grossTotal} {currency}",
    "ai.summary.noFindings": "Es wurden keine deterministischen Abweichungen festgestellt.",
    "ai.summary.findings": "{errors} Fehler und {warnings} Warnungen wurden festgestellt:",
    "ai.summary.disclaimer":
      "Dies ist ein KI-Vorschlag auf Basis strukturierter Befunde und ersetzt keine Prüfung.",
    "ai.action.request_clarification": "Rückfrage versenden",
    "ai.action.assign_reviewer": "An Prüfer zuweisen",
    "ai.action.accept_with_reason": "Mit Begründung akzeptieren",
    "ai.action.manual_review": "Manuelle Prüfung",
    "ai.draft.supplierFallback": "Lieferant",
    "ai.draft.invoiceFallback": "ohne Rechnungsnummer",
    "ai.draft.defaultQuestion":
      "Bitte bestätigen Sie, dass die übermittelten Rechnungsdaten vollständig sind.",
    "ai.draft.subject": "Rückfrage zu Rechnung {invoiceNumber}",
    "ai.draft.greeting": "Guten Tag {supplier},",
    "ai.draft.intro": "zu der Rechnung {invoiceNumber} bitten wir um Klärung folgender Punkte:",
    "ai.draft.closingRequest":
      "Bitte übermitteln Sie eine korrigierte Fassung oder eine kurze Bestätigung. Ein Versand ist nicht vorgesehen; nach Freigabe wird der Entwurf nur intern vermerkt.",
    "ai.draft.signOff": "Freundliche Grüße",
    "ai.draft.team": "Team Rechnungsprüfung",
    "ai.draft.impact":
      "Die Antwort wird erneut geprüft. Es erfolgt keine automatische Buchung, Zahlung oder Externalisierung.",
  },
  en: {
    "ai.summary.invoice": "Invoice {invoiceNumber}",
    "ai.summary.invoiceWithoutNumber": "Invoice without invoice number",
    "ai.summary.supplier": "from {supplierName}",
    "ai.summary.total": "for {grossTotal} {currency}",
    "ai.summary.noFindings": "No deterministic deviations were detected.",
    "ai.summary.findings": "{errors} errors and {warnings} warnings were detected:",
    "ai.summary.disclaimer":
      "This is an AI suggestion based on structured findings and does not replace review.",
    "ai.action.request_clarification": "Send clarification request",
    "ai.action.assign_reviewer": "Assign reviewer",
    "ai.action.accept_with_reason": "Accept with reason",
    "ai.action.manual_review": "Manual review",
    "ai.draft.supplierFallback": "Supplier",
    "ai.draft.invoiceFallback": "without invoice number",
    "ai.draft.defaultQuestion": "Please confirm that the submitted invoice data is complete.",
    "ai.draft.subject": "Clarification request for invoice {invoiceNumber}",
    "ai.draft.greeting": "Dear {supplier},",
    "ai.draft.intro": "Regarding invoice {invoiceNumber}, please clarify the following points:",
    "ai.draft.closingRequest":
      "Please send a corrected version or a brief confirmation. No delivery is intended; after approval the draft is only recorded internally.",
    "ai.draft.signOff": "Kind regards",
    "ai.draft.team": "Invoice review team",
    "ai.draft.impact":
      "The response will be reviewed again. No automatic posting, payment, or externalization occurs.",
  },
  fr: {
    "ai.summary.invoice": "Facture {invoiceNumber}",
    "ai.summary.invoiceWithoutNumber": "Facture sans numéro",
    "ai.summary.supplier": "de {supplierName}",
    "ai.summary.total": "d'un montant de {grossTotal} {currency}",
    "ai.summary.noFindings": "Aucun écart déterministe n'a été détecté.",
    "ai.summary.findings": "{errors} erreurs et {warnings} avertissements ont été détectés :",
    "ai.summary.disclaimer":
      "Ceci est une suggestion IA fondée sur des constats structurés et ne remplace pas la vérification.",
    "ai.action.request_clarification": "Envoyer une demande de clarification",
    "ai.action.assign_reviewer": "Attribuer à un contrôleur",
    "ai.action.accept_with_reason": "Accepter avec motif",
    "ai.action.manual_review": "Vérification manuelle",
    "ai.draft.supplierFallback": "Fournisseur",
    "ai.draft.invoiceFallback": "sans numéro de facture",
    "ai.draft.defaultQuestion":
      "Veuillez confirmer que les données de facture transmises sont complètes.",
    "ai.draft.subject": "Demande de clarification pour la facture {invoiceNumber}",
    "ai.draft.greeting": "Bonjour {supplier},",
    "ai.draft.intro":
      "Concernant la facture {invoiceNumber}, veuillez clarifier les points suivants :",
    "ai.draft.closingRequest":
      "Veuillez transmettre une version corrigée ou une brève confirmation. Aucun envoi n'est prévu ; après approbation, le brouillon est uniquement enregistré en interne.",
    "ai.draft.signOff": "Cordialement",
    "ai.draft.team": "Équipe de vérification des factures",
    "ai.draft.impact":
      "La réponse sera vérifiée à nouveau. Aucune comptabilisation, aucun paiement et aucune externalisation automatiques.",
  },
} satisfies Record<SupportedLocale, MessageCatalog<string>>);

export type AIMessageKey = keyof (typeof AI_MESSAGE_CATALOGS)["de"];

export function formatAiMessage(
  key: AIMessageKey,
  params: MessageParams = {},
  locale: Locale = DEFAULT_LOCALE,
): string {
  const selected = parseLocale(locale);
  const catalog = isSupportedLocale(selected)
    ? AI_MESSAGE_CATALOGS[selected]
    : AI_MESSAGE_CATALOGS.de;
  const template = catalog[key] ?? AI_MESSAGE_CATALOGS.de[key] ?? String(key);
  return interpolate(template, params);
}

export function getSuggestedActionLabels(locale: Locale = DEFAULT_LOCALE) {
  return {
    request_clarification: formatAiMessage("ai.action.request_clarification", {}, locale),
    assign_reviewer: formatAiMessage("ai.action.assign_reviewer", {}, locale),
    accept_with_reason: formatAiMessage("ai.action.accept_with_reason", {}, locale),
    manual_review: formatAiMessage("ai.action.manual_review", {}, locale),
  };
}
