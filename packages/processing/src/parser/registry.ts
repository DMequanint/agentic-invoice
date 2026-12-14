import { ErrorCode, appError } from "@invoice/domain";
import type { InvoiceParser, ParseContext, ParseResult } from "./types";
import { En16931UblParser } from "./en16931-ubl";
import { PdfEmbeddedXmlParser } from "./pdf";

export class ParserRegistry {
  private readonly parsers: InvoiceParser[] = [];

  register(parser: InvoiceParser): this {
    this.parsers.push(parser);
    return this;
  }

  select(data: Buffer, filename: string, mimeType: string): InvoiceParser | null {
    return this.parsers.find((parser) => parser.canParse(data, filename, mimeType)) ?? null;
  }

  parse(data: Buffer, context: ParseContext): ParseResult {
    const parser = this.select(data, context.filename, context.mimeType);
    if (!parser) {
      throw appError(ErrorCode.UNSUPPORTED_MEDIA_TYPE, 415, "error.parser.unsupportedFormat");
    }
    return parser.parse(data, context);
  }

  versions(): Record<string, string> {
    return Object.fromEntries(this.parsers.map((parser) => [parser.formatId, parser.version]));
  }
}

export function defaultParserRegistry(): ParserRegistry {
  return new ParserRegistry().register(new PdfEmbeddedXmlParser()).register(new En16931UblParser());
}
