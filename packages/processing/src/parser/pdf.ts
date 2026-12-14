import { inflateRawSync, inflateSync } from "node:zlib";
import { ErrorCode, appError, badRequestError } from "@invoice/domain";
import type { InvoiceParser, ParseContext, ParseResult } from "./types";
import { En16931UblParser } from "./en16931-ubl";

export const PDF_EXTRACTOR_VERSION = "1.0.0";
const DEFAULT_MAX_XML_BYTES = 10 * 1024 * 1024;
const MAX_STREAMS = 500;
const XML_MARKERS = ["<?xml", "<Invoice", "<CrossIndustryInvoice"];

export function isPdf(data: Buffer, filename: string, mimeType: string): boolean {
  return (
    mimeType === "application/pdf" ||
    filename.toLowerCase().endsWith(".pdf") ||
    data.subarray(0, 5).toString("latin1") === "%PDF-"
  );
}

function looksLikeXml(value: string): boolean {
  return XML_MARKERS.some((marker) => value.includes(marker));
}

export function extractEmbeddedXml(
  data: Buffer,
  maxXmlBytes = DEFAULT_MAX_XML_BYTES,
): Buffer | null {
  const raw = data.toString("latin1");
  let index = 0;
  let scanned = 0;
  while (scanned < MAX_STREAMS) {
    const start = raw.indexOf("stream", index);
    if (start < 0) break;
    let contentStart = start + "stream".length;
    if (raw[contentStart] === "\r") contentStart += 1;
    if (raw[contentStart] === "\n") contentStart += 1;
    const end = raw.indexOf("endstream", contentStart);
    if (end < 0) break;
    scanned += 1;

    let content = raw.slice(contentStart, end);
    if (content.endsWith("\r\n")) content = content.slice(0, -2);
    else if (content.endsWith("\n") || content.endsWith("\r")) content = content.slice(0, -1);

    const candidates = [content];
    const compressed = Buffer.from(content, "latin1");
    for (const inflate of [inflateSync, inflateRawSync]) {
      try {
        candidates.push(inflate(compressed, { maxOutputLength: maxXmlBytes }).toString("utf8"));
      } catch {
        continue;
      }
    }
    const match = candidates.find((candidate) => looksLikeXml(candidate));
    if (match) return Buffer.from(match, "utf8");
    index = end + "endstream".length;
  }
  return null;
}

export class PdfEmbeddedXmlParser implements InvoiceParser {
  readonly formatId = "pdf-embedded-xml";
  readonly version = PDF_EXTRACTOR_VERSION;

  constructor(private readonly delegate: InvoiceParser = new En16931UblParser()) {}

  canParse(data: Buffer, filename: string, mimeType: string): boolean {
    return isPdf(data, filename, mimeType);
  }

  parse(data: Buffer, context: ParseContext): ParseResult {
    const xml = extractEmbeddedXml(data);
    if (!xml) {
      throw appError(
        ErrorCode.UNSUPPORTED_MEDIA_TYPE,
        415,
        "error.parser.pdfWithoutStructuredData",
      );
    }
    const text = xml.toString("utf8");
    if (text.includes("\0")) throw badRequestError("error.document.invalidCharacters");
    if (/<!DOCTYPE|<!ENTITY/i.test(text)) {
      throw badRequestError("error.document.dangerousEntities");
    }
    return this.delegate.parse(xml, {
      ...context,
      filename: `${context.filename.replace(/\.[^.]*$/, "")}.xml`,
      mimeType: "application/xml",
    });
  }
}
