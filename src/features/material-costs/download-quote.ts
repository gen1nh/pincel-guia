import type { StudioLanguage } from '../../domain/i18n';
import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFPage,
  type RGB,
} from 'pdf-lib';
import type { ProposalFields } from '../../infrastructure/material-cost-draft-store';
import { PUBLIC_HOST, SITE_NAME } from '../../domain/site-config';
import { downloadBlob } from '../../infrastructure/file-io';
import {
  defaultQuoteExportCopy,
  resolveQuotePresentation,
  type QuoteExportCopy,
  type QuoteThemeId,
} from './quote-template';

const SHEET: [number, number] = [595, 842];
const MARGIN_X = 44;
const CONTENT_W = SHEET[0] - MARGIN_X * 2;
const BOTTOM_SAFE_Y = 128;

const C_OBSIDIAN = rgb(0.055, 0.055, 0.063);
const C_SURFACE = rgb(0.11, 0.11, 0.125);
const C_ALABASTER = rgb(0.955, 0.94, 0.905);
const C_WARM_PAPER = rgb(0.985, 0.98, 0.968);
const C_WARM_CARD = rgb(0.953, 0.937, 0.902);
const C_WHITE = rgb(1, 1, 1);
const C_LIGHT_CARD = rgb(0.965, 0.967, 0.972);
const C_BORDER_WARM = rgb(0.885, 0.865, 0.825);
const C_BORDER_COOL = rgb(0.87, 0.88, 0.9);
const C_INK = rgb(0.09, 0.09, 0.105);
const C_MUTED = rgb(0.45, 0.44, 0.42);
const C_MUTED_LIGHT = rgb(0.68, 0.66, 0.63);

function hexToRgb(hex: string): RGB {
  const clean = /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#ff6b4a';
  return rgb(
    parseInt(clean.slice(1, 3), 16) / 255,
    parseInt(clean.slice(3, 5), 16) / 255,
    parseInt(clean.slice(5, 7), 16) / 255,
  );
}

function sanitize(value: string, font: PDFFont) {
  const supported = new Set(font.getCharacterSet());
  const text = value
    .normalize('NFC')
    .replaceAll('\r\n', '\n')
    .replaceAll('\t', ' ');
  if (
    Array.from(text).some(
      (char) => char !== '\n' && !supported.has(char.codePointAt(0)!),
    )
  ) {
    throw new RangeError(
      'Há caracteres que o download direto não consegue imprimir. Use “Exportar PDF” para preservar o texto na impressão do navegador.',
    );
  }
  return text;
}

function wrapParagraphs(
  text: string,
  font: PDFFont,
  size: number,
  maxWidth: number,
) {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    if (!paragraph.trim()) {
      lines.push('');
      continue;
    }
    let line = '';
    for (const char of paragraph) {
      if (font.widthOfTextAtSize(line + char, size) > maxWidth) {
        const space = line.lastIndexOf(' ');
        if (space > 0) {
          lines.push(line.slice(0, space));
          line = line.slice(space + 1) + char;
        } else {
          lines.push(line);
          line = char;
        }
      } else {
        line += char;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

function drawRight(
  page: PDFPage,
  text: string,
  rightX: number,
  y: number,
  size: number,
  font: PDFFont,
  color: RGB,
) {
  const width = font.widthOfTextAtSize(text, size);
  page.drawText(text, { x: rightX - width, y, size, font, color });
}

export async function downloadQuote({
  proposal,
  pieces,
  totalAmount,
  formatCurrency,
  copy = defaultQuoteExportCopy,
  issuedAtIso,
  language = 'pt',
}: {
  proposal: ProposalFields;
  pieces: number;
  totalAmount: number;
  formatCurrency: (val: number) => string;
  copy?: QuoteExportCopy;
  issuedAtIso?: string;
  language?: StudioLanguage;
}) {
  const theme: QuoteThemeId =
    proposal.quoteTheme === 'studio' || proposal.quoteTheme === 'minimal'
      ? proposal.quoteTheme
      : 'editorial';
  const accent = hexToRgb(proposal.quoteAccent || '#ff6b4a');
  const view = resolveQuotePresentation(
    proposal,
    pieces,
    totalAmount,
    formatCurrency,
    copy,
    issuedAtIso,
    language,
  );

  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const italic = await doc.embedFont(StandardFonts.TimesRomanItalic);

  let embeddedLogo: Awaited<ReturnType<typeof doc.embedPng>> | undefined;
  if (proposal.quoteLogo?.startsWith('data:image/png;base64,')) {
    try {
      const b64 = proposal.quoteLogo.split(',')[1] ?? '';
      const bin = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
      embeddedLogo = await doc.embedPng(bin);
    } catch {
      embeddedLogo = undefined;
    }
  }

  const rawSeller = proposal.seller.trim();
  const sellerText = sanitize(view.seller, bold);
  const contactText = sanitize(view.contact, regular);
  const clientText = sanitize(view.client, bold);
  const projectText = sanitize(view.project, bold);
  const totalText = sanitize(view.totalFormatted, bold);
  const unitText = sanitize(view.unitFormatted, regular);
  const unitLineText = view.unitSummaryLine
    ? sanitize(view.unitSummaryLine, regular)
    : '';
  const termsText = view.terms ? sanitize(view.terms, regular) : '';
  const validityText = sanitize(view.validity, bold);
  const issuedAt = sanitize(view.issuedAt, regular);
  const issuedPrefix = sanitize(view.copy.issuedAtPrefix, regular);
  const initials = sanitize(view.initials, bold);

  const isMinimal = theme === 'minimal';
  const isEditorial = theme === 'editorial';
  const isStudio = theme === 'studio';

  const paperColor = isMinimal ? C_WHITE : C_WARM_PAPER;
  const cardBg = isMinimal ? C_LIGHT_CARD : C_WARM_CARD;
  const borderColor = isMinimal ? C_BORDER_COOL : C_BORDER_WARM;
  const rightEdge = SHEET[0] - MARGIN_X;

  const addSheet = () => {
    const p = doc.addPage(SHEET);
    p.drawRectangle({
      x: 0,
      y: 0,
      width: SHEET[0],
      height: SHEET[1],
      color: paperColor,
    });
    return p;
  };

  let page = addSheet();
  let y = SHEET[1];

  // Header Section per selected theme
  if (isStudio) {
    const headerH = 114;
    const headerY = SHEET[1] - headerH;
    page.drawRectangle({
      x: 0,
      y: headerY,
      width: SHEET[0],
      height: headerH,
      color: C_OBSIDIAN,
    });
    page.drawRectangle({
      x: 0,
      y: SHEET[1] - 4,
      width: SHEET[0],
      height: 4,
      color: accent,
    });

    if (embeddedLogo) {
      const scale = Math.min(38 / embeddedLogo.width, 38 / embeddedLogo.height);
      const dw = embeddedLogo.width * scale;
      const dh = embeddedLogo.height * scale;
      page.drawImage(embeddedLogo, {
        x: MARGIN_X + (38 - dw) / 2,
        y: headerY + 38 + (38 - dh) / 2,
        width: dw,
        height: dh,
      });
    } else {
      page.drawRectangle({
        x: MARGIN_X,
        y: headerY + 38,
        width: 38,
        height: 38,
        color: accent,
      });
      const initW = bold.widthOfTextAtSize(initials, 13);
      page.drawText(initials, {
        x: MARGIN_X + (38 - initW) / 2,
        y: headerY + 52,
        size: 13,
        font: bold,
        color: C_OBSIDIAN,
      });
    }

    page.drawText(sellerText.slice(0, 32), {
      x: MARGIN_X + 50,
      y: headerY + 60,
      size: 17,
      font: bold,
      color: C_ALABASTER,
    });
    page.drawText(contactText.slice(0, 48), {
      x: MARGIN_X + 50,
      y: headerY + 42,
      size: 9.5,
      font: regular,
      color: C_MUTED_LIGHT,
    });

    drawRight(
      page,
      sanitize(view.copy.docEyebrow.toUpperCase(), bold),
      rightEdge,
      headerY + 72,
      8,
      bold,
      accent,
    );
    drawRight(
      page,
      sanitize(view.copy.docTitle, bold),
      rightEdge,
      headerY + 49,
      21,
      bold,
      C_ALABASTER,
    );
    drawRight(
      page,
      `${issuedPrefix} ${issuedAt}`,
      rightEdge,
      headerY + 32,
      8.5,
      regular,
      C_MUTED_LIGHT,
    );
    y = headerY - 24;
  } else {
    page.drawRectangle({
      x: 0,
      y: SHEET[1] - 5,
      width: SHEET[0],
      height: 5,
      color: accent,
    });
    const topY = SHEET[1] - 44;

    if (embeddedLogo) {
      const scale = Math.min(36 / embeddedLogo.width, 36 / embeddedLogo.height);
      const dw = embeddedLogo.width * scale;
      const dh = embeddedLogo.height * scale;
      page.drawImage(embeddedLogo, {
        x: MARGIN_X + (36 - dw) / 2,
        y: topY - 30 + (36 - dh) / 2,
        width: dw,
        height: dh,
      });
    } else if (isEditorial) {
      page.drawCircle({
        x: MARGIN_X + 18,
        y: topY - 12,
        size: 18,
        color: C_OBSIDIAN,
      });
      const initW = bold.widthOfTextAtSize(initials, 12);
      page.drawText(initials, {
        x: MARGIN_X + 18 - initW / 2,
        y: topY - 16,
        size: 12,
        font: bold,
        color: C_ALABASTER,
      });
    } else {
      page.drawRectangle({
        x: MARGIN_X,
        y: topY - 30,
        width: 36,
        height: 36,
        color: cardBg,
        borderColor,
        borderWidth: 1,
      });
      const initW = bold.widthOfTextAtSize(initials, 12);
      page.drawText(initials, {
        x: MARGIN_X + (36 - initW) / 2,
        y: topY - 16,
        size: 12,
        font: bold,
        color: C_INK,
      });
    }

    page.drawText(sellerText.slice(0, 32), {
      x: MARGIN_X + 46,
      y: topY - 8,
      size: 17,
      font: isEditorial ? italic : bold,
      color: C_INK,
    });
    page.drawText(contactText.slice(0, 48), {
      x: MARGIN_X + 46,
      y: topY - 24,
      size: 9.5,
      font: regular,
      color: C_MUTED,
    });

    drawRight(
      page,
      sanitize(view.copy.docEyebrow.toUpperCase(), bold),
      rightEdge,
      topY - 2,
      8,
      bold,
      C_MUTED,
    );
    drawRight(
      page,
      sanitize(view.copy.docTitle, bold),
      rightEdge,
      topY - 22,
      20,
      isEditorial ? italic : bold,
      C_INK,
    );

    const ruleY = topY - 46;
    page.drawLine({
      start: { x: MARGIN_X, y: ruleY },
      end: { x: rightEdge, y: ruleY },
      thickness: 1,
      color: borderColor,
    });
    y = ruleY - 20;
  }

  // Client / Studio / Validity Meta Panel
  const metaH = 58;
  page.drawRectangle({
    x: MARGIN_X,
    y: y - metaH,
    width: CONTENT_W,
    height: metaH,
    color: cardBg,
    borderColor,
    borderWidth: 1,
  });

  const col1X = MARGIN_X + 16;
  const col2X = MARGIN_X + 190;
  const col3X = MARGIN_X + 365;

  page.drawText(sanitize(view.copy.forClient.toUpperCase(), bold), {
    x: col1X,
    y: y - 18,
    size: 7.5,
    font: bold,
    color: C_MUTED,
  });
  page.drawText(clientText.slice(0, 28), {
    x: col1X,
    y: y - 36,
    size: 10.5,
    font: bold,
    color: C_INK,
  });

  page.drawText(sanitize(view.copy.issuer.toUpperCase(), bold), {
    x: col2X,
    y: y - 18,
    size: 7.5,
    font: bold,
    color: C_MUTED,
  });
  page.drawText(sellerText.slice(0, 28), {
    x: col2X,
    y: y - 36,
    size: 10.5,
    font: bold,
    color: C_INK,
  });

  page.drawText(sanitize(view.copy.validity.toUpperCase(), bold), {
    x: col3X,
    y: y - 18,
    size: 7.5,
    font: bold,
    color: C_MUTED,
  });
  page.drawText(validityText, {
    x: col3X,
    y: y - 36,
    size: 10.5,
    font: bold,
    color: C_INK,
  });

  // Deliverables Table Header
  y -= metaH + 22;
  const drawTableHeader = (targetPage: PDFPage, topYPos: number) => {
    const thH = 26;
    targetPage.drawRectangle({
      x: MARGIN_X,
      y: topYPos - thH,
      width: CONTENT_W,
      height: thH,
      color: isMinimal ? cardBg : C_SURFACE,
      borderColor: isMinimal ? borderColor : undefined,
      borderWidth: isMinimal ? 1 : 0,
    });
    const thTextColor = isMinimal ? C_INK : C_ALABASTER;
    targetPage.drawText(sanitize(view.copy.colService.toUpperCase(), bold), {
      x: MARGIN_X + 14,
      y: topYPos - 17,
      size: 8,
      font: bold,
      color: thTextColor,
    });
    drawRight(
      targetPage,
      sanitize(view.copy.colPieces.toUpperCase(), bold),
      rightEdge - 172,
      topYPos - 17,
      8,
      bold,
      thTextColor,
    );
    drawRight(
      targetPage,
      sanitize((view.copy.unitHeader ?? 'UNIT.').toUpperCase(), bold),
      rightEdge - 92,
      topYPos - 17,
      8,
      bold,
      thTextColor,
    );
    drawRight(
      targetPage,
      sanitize(view.copy.colTotal.toUpperCase(), bold),
      rightEdge - 14,
      topYPos - 17,
      8,
      bold,
      thTextColor,
    );
    return topYPos - thH;
  };

  y = drawTableHeader(page, y);

  // Chunk project lines cleanly across pages if project description is very long
  const projLines = wrapParagraphs(projectText, bold, 11, 236);
  const scopeSub = sanitize(
    `${view.copy.customOrderPrefix} · ${view.piecesLabel}`,
    regular,
  );
  let idx = 0;
  let drewPrices = false;

  while (idx < projLines.length || !drewPrices) {
    const maxLinesThisSheet = Math.max(
      1,
      Math.floor((y - BOTTOM_SAFE_Y - 38) / 15),
    );
    const slice = projLines.slice(idx, idx + maxLinesThisSheet);
    const isLastChunk = idx + slice.length >= projLines.length;
    const rowH = Math.max(54, slice.length * 15 + (isLastChunk ? 34 : 24));

    if (y - rowH < BOTTOM_SAFE_Y) {
      page = addSheet();
      y = drawTableHeader(page, SHEET[1] - 54);
      continue;
    }

    page.drawRectangle({
      x: MARGIN_X,
      y: y - rowH,
      width: CONTENT_W,
      height: rowH,
      color: C_WHITE,
      borderColor,
      borderWidth: 1,
    });

    let lineY = y - 20;
    for (const line of slice) {
      if (line) {
        page.drawText(line, {
          x: MARGIN_X + 14,
          y: lineY,
          size: 11,
          font: bold,
          color: C_INK,
        });
      }
      lineY -= 15;
    }

    if (isLastChunk) {
      page.drawText(scopeSub, {
        x: MARGIN_X + 14,
        y: lineY - 2,
        size: 8.5,
        font: regular,
        color: C_MUTED,
      });
    }

    if (!drewPrices) {
      drawRight(
        page,
        sanitize(`${pieces} ${view.copy.perUnitShort ?? 'un.'}`, regular),
        rightEdge - 172,
        y - 22,
        10,
        regular,
        C_INK,
      );
      drawRight(page, unitText, rightEdge - 92, y - 22, 10, regular, C_INK);
      drawRight(page, totalText, rightEdge - 14, y - 22, 11, bold, C_INK);
      drewPrices = true;
    }

    idx += slice.length;
    y -= rowH;
    if (!isLastChunk) {
      page = addSheet();
      y = drawTableHeader(page, SHEET[1] - 54);
    }
  }

  y -= 20;

  // Investment Summary Box (moves cleanly to next sheet if close to bottom)
  const boxW = 256;
  const boxH = pieces > 1 ? 74 : 58;
  if (y - boxH < BOTTOM_SAFE_Y) {
    page = addSheet();
    y = SHEET[1] - 54;
  }

  const boxX = rightEdge - boxW;
  const totalBoxBg = isMinimal ? cardBg : C_SURFACE;
  const totalBoxLabel = isMinimal ? C_MUTED : C_MUTED_LIGHT;
  const totalBoxInk = isMinimal ? C_INK : C_ALABASTER;

  page.drawRectangle({
    x: boxX,
    y: y - boxH,
    width: boxW,
    height: boxH,
    color: totalBoxBg,
    borderColor: isMinimal ? borderColor : undefined,
    borderWidth: isMinimal ? 1 : 0,
  });
  page.drawRectangle({
    x: boxX,
    y: y - boxH,
    width: 4,
    height: boxH,
    color: accent,
  });
  page.drawText(
    sanitize(
      (view.copy.totalInvestmentLabel ?? 'TOTAL DO INVESTIMENTO').toUpperCase(),
      bold,
    ),
    {
      x: boxX + 16,
      y: y - 18,
      size: 7.5,
      font: bold,
      color: totalBoxLabel,
    },
  );
  page.drawText(totalText, {
    x: boxX + 16,
    y: y - 42,
    size: 20,
    font: bold,
    color: totalBoxInk,
  });
  if (unitLineText) {
    page.drawText(unitLineText, {
      x: boxX + 16,
      y: y - 59,
      size: 8.5,
      font: regular,
      color: totalBoxLabel,
    });
  }

  y -= boxH + 28;

  // Conditions / Terms section
  if (termsText) {
    const termsLines = wrapParagraphs(termsText, regular, 10, CONTENT_W - 22);
    if (y < BOTTOM_SAFE_Y) {
      page = addSheet();
      y = SHEET[1] - 54;
    }
    page.drawRectangle({
      x: MARGIN_X,
      y: y - 12,
      width: 3,
      height: 12,
      color: accent,
    });
    page.drawText(sanitize(view.copy.termsTitle.toUpperCase(), bold), {
      x: MARGIN_X + 10,
      y: y - 10,
      size: 8.5,
      font: bold,
      color: C_INK,
    });
    y -= 28;
    for (const line of termsLines) {
      if (y < BOTTOM_SAFE_Y) {
        page = addSheet();
        y = SHEET[1] - 54;
      }
      if (line) {
        page.drawText(line, {
          x: MARGIN_X + 10,
          y,
          size: 10,
          font: regular,
          color: C_INK,
        });
      }
      y -= 15.5;
    }
    y -= 12;
  }

  // Client Approval Strip above footer
  if (y < BOTTOM_SAFE_Y) {
    page = addSheet();
  }
  const sigY = 82;
  page.drawLine({
    start: { x: MARGIN_X, y: sigY + 14 },
    end: { x: MARGIN_X + 260, y: sigY + 14 },
    thickness: 0.75,
    color: borderColor,
  });
  page.drawText(
    proposal.client.trim()
      ? sanitize(
          `${view.copy.approvedByPrefix} · ${clientText.slice(0, 32)}`,
          regular,
        )
      : sanitize(view.copy.forClient, regular),
    {
      x: MARGIN_X,
      y: sigY,
      size: 8.5,
      font: regular,
      color: C_MUTED,
    },
  );
  page.drawLine({
    start: { x: rightEdge - 140, y: sigY + 14 },
    end: { x: rightEdge, y: sigY + 14 },
    thickness: 0.75,
    color: borderColor,
  });
  drawRight(
    page,
    sanitize(view.copy.approvalDateLabel ?? 'Data de aprovação', regular),
    rightEdge,
    sigY,
    8.5,
    regular,
    C_MUTED,
  );

  // Subtle artist-first footers across pages
  const allPages = doc.getPages();
  allPages.forEach((p, pageIdx) => {
    p.drawLine({
      start: { x: MARGIN_X, y: 46 },
      end: { x: rightEdge, y: 46 },
      thickness: 0.75,
      color: borderColor,
    });
    const footerBrand = rawSeller
      ? `${sellerText.slice(0, 38)} · ${view.copy.validity}: ${validityText}`
      : `${SITE_NAME} · ${PUBLIC_HOST}`;
    p.drawText(footerBrand, {
      x: MARGIN_X,
      y: 30,
      size: 8.5,
      font: regular,
      color: C_MUTED,
    });
    drawRight(
      p,
      allPages.length > 1
        ? sanitize(
            `${(view.copy.pageOfPages ?? 'Página {current} de {total}')
              .replace('{current}', String(pageIdx + 1))
              .replace('{total}', String(allPages.length))} · ${issuedAt}`,
            regular,
          )
        : `${issuedPrefix} ${issuedAt}`,
      rightEdge,
      30,
      8.5,
      regular,
      C_MUTED,
    );
  });

  const bytes = new Uint8Array(await doc.save());
  downloadBlob(
    new Blob([bytes], { type: 'application/pdf' }),
    'orcamento-pincel-guia.pdf',
  );
}
