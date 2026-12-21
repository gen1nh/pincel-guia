import type { StudioLanguage } from '../../domain/i18n';
import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type RGB,
} from 'pdf-lib';
import type { ProposalFields } from '../../infrastructure/material-cost-draft-store';
import { PUBLIC_HOST, SITE_NAME } from '../../domain/site-config';
import { downloadBlob } from '../../infrastructure/file-io';
import {
  defaultQuoteExportCopy,
  resolveQuotePresentation,
  type QuoteExportCopy,
  type QuotePackageOption,
  type QuoteThemeId,
} from './quote-template';

const SHEET: [number, number] = [595, 842];
const MARGIN_X = 44;
const CONTENT_W = SHEET[0] - MARGIN_X * 2;
/** Lowest content edge; keeps room for the signature strip and footer. */
const BOTTOM_SAFE_Y = 128;
/** Top cursor on continuation pages. */
const CONTINUATION_TOP_Y = SHEET[1] - 54;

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

/**
 * The standard PDF fonts cover Latin-1-ish text only. Fail loudly, naming
 * the offending characters, instead of silently dropping or mangling them.
 */
function sanitize(value: string, font: PDFFont) {
  const supported = new Set(font.getCharacterSet());
  const text = value
    .normalize('NFC')
    .replaceAll('\r\n', '\n')
    .replaceAll('\t', ' ');
  const unsupported = [
    ...new Set(
      Array.from(text).filter(
        (char) => char !== '\n' && !supported.has(char.codePointAt(0)!),
      ),
    ),
  ];
  if (unsupported.length) {
    const shown = unsupported.slice(0, 6).join(' ');
    throw new RangeError(
      `Há caracteres não suportados na exportação em PDF: ${shown}. Remova ou substitua esses caracteres e tente novamente.`,
    );
  }
  return text;
}

function wrapText(
  text: string,
  font: PDFFont,
  size: number,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    if (!paragraph.trim()) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate;
        continue;
      }
      if (current) lines.push(current);
      let rest = word;
      while (font.widthOfTextAtSize(rest, size) > maxWidth) {
        let cut = 1;
        while (
          cut < rest.length &&
          font.widthOfTextAtSize(rest.slice(0, cut + 1), size) <= maxWidth
        ) {
          cut += 1;
        }
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      current = rest;
    }
    if (current) lines.push(current);
  }
  return lines.length ? lines : [''];
}

export async function downloadQuote({
  proposal,
  pieces,
  totalAmount,
  formatCurrency,
  copy = defaultQuoteExportCopy,
  issuedAtIso,
  language = 'pt',
  details,
  packages,
}: {
  proposal: ProposalFields;
  pieces: number;
  totalAmount: number;
  formatCurrency: (val: number) => string;
  copy?: QuoteExportCopy;
  issuedAtIso?: string;
  language?: StudioLanguage;
  /** Already-localized client-facing lines; never internal costs. */
  details?: string[];
  packages?: QuotePackageOption[];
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
    { details, packages },
  );

  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const italic = await doc.embedFont(StandardFonts.TimesRomanItalic);

  const isMinimal = theme === 'minimal';
  const isEditorial = theme === 'editorial';
  const isStudio = theme === 'studio';
  const displayFont = isEditorial ? italic : bold;

  // Validate every string against the font that will actually draw it,
  // before building any page, so unsupported text fails with a clear error.
  const s = (value: string, font: PDFFont) => sanitize(value, font);
  const sellerText = s(view.seller, displayFont);
  const subtitleText = s(view.subtitle, regular);
  const contactText = s(view.contact, regular);
  const clientText = s(view.client, bold);
  const projectText = s(view.project, bold);
  const totalText = s(view.totalFormatted, bold);
  const unitText = s(view.unitFormatted, regular);
  const unitLineText = view.unitSummaryLine
    ? s(view.unitSummaryLine, regular)
    : '';
  const termsText = view.terms ? s(view.terms, regular) : '';
  const validityText = s(view.validity, bold);
  const issuedAt = s(view.issuedAt, regular);
  const issuedPrefix = s(view.copy.issuedAtPrefix, regular);
  const initials = s(view.initials, bold);
  const detailTexts = view.details.map((line) => s(line, regular));
  const packageTexts = view.packages.map((option) => ({
    label: s(option.label, bold),
    totalFormatted: s(option.totalFormatted, bold),
    selected: option.selected,
  }));
  const copyText = {
    docEyebrow: s(view.copy.docEyebrow.toUpperCase(), bold),
    docTitle: s(view.copy.docTitle, displayFont),
    forClient: s(view.copy.forClient.toUpperCase(), bold),
    issuer: s(view.copy.issuer.toUpperCase(), bold),
    validity: s(view.copy.validity.toUpperCase(), bold),
    colService: s(view.copy.colService.toUpperCase(), bold),
    colPieces: s(view.copy.colPieces.toUpperCase(), bold),
    unitHeader: s(view.copy.unitHeader.toUpperCase(), bold),
    scopeTitle: s(view.copy.scopeTitle.toUpperCase(), bold),
    packagesTitle: s(view.copy.packagesTitle.toUpperCase(), bold),
    conditionsTitle: s(view.copy.conditionsTitle.toUpperCase(), bold),
    selectedLabel: s(view.copy.selectedLabel.toUpperCase(), bold),
    totalInvestmentLabel: s(view.copy.totalInvestmentLabel.toUpperCase(), bold),
    scopeSub: s(
      `${view.copy.customOrderPrefix} · ${view.piecesLabel}`,
      regular,
    ),
    piecesValue: s(`${view.pieces} ${view.copy.perUnitShort}`, regular),
    approvedBy: view.client
      ? s(`${view.copy.approvedByPrefix} · ${view.client}`, regular)
      : s(view.copy.forClient, regular),
    approvalDateLabel: s(view.copy.approvalDateLabel, regular),
    validityFooterLabel: s(view.copy.validity, regular),
    pageOfPages: s(view.copy.pageOfPages, regular),
  };

  // Document metadata: the most accessibility pdf-lib can offer (it cannot
  // produce tagged PDF). Author is set only when a real seller exists.
  doc.setTitle(
    view.project
      ? `${view.copy.docTitle} — ${view.project}`
      : view.copy.docTitle,
    { showInWindowTitleBar: true },
  );
  if (view.seller) doc.setAuthor(view.seller);
  doc.setSubject(view.subtitle);
  doc.setCreator(SITE_NAME);
  doc.setLanguage(
    language === 'pt' ? 'pt-BR' : language === 'es' ? 'es' : 'en',
  );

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
  /** Top edge available for the next block. */
  let y = SHEET[1];

  const newPage = (topY = CONTINUATION_TOP_Y) => {
    page = addSheet();
    y = topY;
  };
  const ensureSpace = (height: number) => {
    if (y - height < BOTTOM_SAFE_Y) newPage();
  };
  const drawLines = (
    lines: string[],
    x: number,
    firstBaseline: number,
    size: number,
    font: PDFFont,
    color: RGB,
    lineHeight: number,
    rightX?: number,
  ) => {
    lines.forEach((line, index) => {
      if (!line) return;
      const drawX =
        rightX === undefined ? x : rightX - font.widthOfTextAtSize(line, size);
      page.drawText(line, {
        x: drawX,
        y: firstBaseline - index * lineHeight,
        size,
        font,
        color,
      });
    });
  };

  // ---- Header -------------------------------------------------------------
  const brandX = MARGIN_X + 50;
  const brandW = 262;
  const sellerLines = sellerText
    ? wrapText(sellerText, displayFont, 17, brandW)
    : [];
  const subtitleLines = wrapText(subtitleText, regular, 9.5, brandW);
  const contactLines = contactText
    ? wrapText(contactText, regular, 9.5, brandW)
    : [];
  const brandH =
    sellerLines.length * 21 +
    subtitleLines.length * 13 +
    contactLines.length * 13;

  const rightW = 168;
  const eyebrowLines = wrapText(copyText.docEyebrow, bold, 8, rightW);
  const titleLines = wrapText(copyText.docTitle, displayFont, 20, rightW);
  const issuedLines = isStudio
    ? wrapText(`${issuedPrefix} ${issuedAt}`, regular, 8.5, rightW)
    : [];
  const rightH =
    eyebrowLines.length * 11 + titleLines.length * 24 + issuedLines.length * 12;

  const logoSize = isStudio ? 38 : 36;
  const headerContentH = Math.max(logoSize, brandH, rightH);
  const headerTopPad = isStudio ? 34 : 40;
  const headerH = headerTopPad + headerContentH + (isStudio ? 26 : 18);
  const contentTop = SHEET[1] - headerTopPad;

  if (isStudio) {
    page.drawRectangle({
      x: 0,
      y: SHEET[1] - headerH,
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
  } else {
    page.drawRectangle({
      x: 0,
      y: SHEET[1] - 5,
      width: SHEET[0],
      height: 5,
      color: accent,
    });
  }

  if (embeddedLogo) {
    const scale = Math.min(
      logoSize / embeddedLogo.width,
      logoSize / embeddedLogo.height,
    );
    const dw = embeddedLogo.width * scale;
    const dh = embeddedLogo.height * scale;
    page.drawImage(embeddedLogo, {
      x: MARGIN_X + (logoSize - dw) / 2,
      y: contentTop - logoSize + (logoSize - dh) / 2,
      width: dw,
      height: dh,
    });
  } else {
    if (isEditorial) {
      page.drawCircle({
        x: MARGIN_X + logoSize / 2,
        y: contentTop - logoSize / 2,
        size: logoSize / 2,
        color: C_OBSIDIAN,
      });
    } else {
      page.drawRectangle({
        x: MARGIN_X,
        y: contentTop - logoSize,
        width: logoSize,
        height: logoSize,
        color: isStudio ? accent : cardBg,
        borderColor: isMinimal ? borderColor : undefined,
        borderWidth: isMinimal ? 1 : 0,
      });
    }
    if (initials) {
      const initW = bold.widthOfTextAtSize(initials, 12);
      page.drawText(initials, {
        x: MARGIN_X + (logoSize - initW) / 2,
        y: contentTop - logoSize / 2 - 4,
        size: 12,
        font: bold,
        color: isStudio ? C_OBSIDIAN : isEditorial ? C_ALABASTER : C_INK,
      });
    }
  }

  let brandBaseline = contentTop - 15;
  drawLines(
    sellerLines,
    brandX,
    brandBaseline,
    17,
    displayFont,
    isStudio ? C_ALABASTER : C_INK,
    21,
  );
  brandBaseline -= sellerLines.length * 21;
  drawLines(
    subtitleLines,
    brandX,
    brandBaseline + (sellerLines.length ? 6 : 3),
    9.5,
    regular,
    isStudio ? C_MUTED_LIGHT : C_MUTED,
    13,
  );
  brandBaseline -= subtitleLines.length * 13;
  drawLines(
    contactLines,
    brandX,
    brandBaseline + (sellerLines.length ? 6 : 3),
    9.5,
    regular,
    isStudio ? C_MUTED_LIGHT : C_MUTED,
    13,
  );

  let rightBaseline = contentTop - 8;
  drawLines(
    eyebrowLines,
    0,
    rightBaseline,
    8,
    bold,
    isStudio ? accent : C_MUTED,
    11,
    rightEdge,
  );
  rightBaseline -= eyebrowLines.length * 11 + 12;
  drawLines(
    titleLines,
    0,
    rightBaseline,
    20,
    displayFont,
    isStudio ? C_ALABASTER : C_INK,
    24,
    rightEdge,
  );
  rightBaseline -= titleLines.length * 24;
  drawLines(
    issuedLines,
    0,
    rightBaseline + 8,
    8.5,
    regular,
    C_MUTED_LIGHT,
    12,
    rightEdge,
  );

  if (isStudio) {
    y = SHEET[1] - headerH - 24;
  } else {
    const ruleY = SHEET[1] - headerH;
    page.drawLine({
      start: { x: MARGIN_X, y: ruleY },
      end: { x: rightEdge, y: ruleY },
      thickness: 1,
      color: borderColor,
    });
    y = ruleY - 20;
  }

  // ---- Client / issuer / validity panel ------------------------------------
  const metaCols = [
    {
      label: copyText.forClient,
      value: clientText || '—',
      x: MARGIN_X + 16,
      w: 158,
    },
    {
      label: copyText.issuer,
      value: sellerText || '—',
      x: MARGIN_X + 190,
      w: 159,
    },
    {
      label: copyText.validity,
      value: validityText,
      x: MARGIN_X + 365,
      w: 126,
    },
  ].map((col) => ({
    ...col,
    labelLines: wrapText(col.label, bold, 7.5, col.w),
    valueLines: wrapText(col.value, bold, 10.5, col.w),
  }));
  const metaH = Math.max(
    ...metaCols.map(
      (col) => 34 + col.labelLines.length * 10 + col.valueLines.length * 14,
    ),
  );
  ensureSpace(metaH);
  page.drawRectangle({
    x: MARGIN_X,
    y: y - metaH,
    width: CONTENT_W,
    height: metaH,
    color: cardBg,
    borderColor,
    borderWidth: 1,
  });
  for (const col of metaCols) {
    drawLines(col.labelLines, col.x, y - 18, 7.5, bold, C_MUTED, 10);
    drawLines(
      col.valueLines,
      col.x,
      y - 18 - col.labelLines.length * 10 - 8,
      10.5,
      bold,
      C_INK,
      14,
    );
  }
  y -= metaH + 22;

  // ---- Service row ----------------------------------------------------------
  const serviceLabelLines = wrapText(copyText.colService, bold, 8, 252);
  const piecesHeaderLines = wrapText(copyText.colPieces, bold, 8, 72);
  const unitHeaderLines = wrapText(copyText.unitHeader, bold, 8, 78);
  const tableHeaderH =
    Math.max(
      serviceLabelLines.length,
      piecesHeaderLines.length,
      unitHeaderLines.length,
    ) *
      11 +
    15;
  const drawTableHeader = () => {
    page.drawRectangle({
      x: MARGIN_X,
      y: y - tableHeaderH,
      width: CONTENT_W,
      height: tableHeaderH,
      color: isMinimal ? cardBg : C_SURFACE,
      borderColor: isMinimal ? borderColor : undefined,
      borderWidth: isMinimal ? 1 : 0,
    });
    const thColor = isMinimal ? C_INK : C_ALABASTER;
    drawLines(serviceLabelLines, MARGIN_X + 14, y - 16, 8, bold, thColor, 11);
    drawLines(
      piecesHeaderLines,
      0,
      y - 16,
      8,
      bold,
      thColor,
      11,
      rightEdge - 92,
    );
    drawLines(unitHeaderLines, 0, y - 16, 8, bold, thColor, 11, rightEdge - 14);
    y -= tableHeaderH;
  };

  const mainLines = projectText
    ? wrapText(projectText, bold, 11, 252)
    : wrapText(copyText.scopeSub, bold, 11, 252);
  const subLines = projectText
    ? wrapText(copyText.scopeSub, regular, 8.5, 252)
    : [];
  const piecesValueLines = wrapText(copyText.piecesValue, regular, 10, 72);
  const unitValueLines = wrapText(unitText, regular, 10, 78);
  const priceLinesH =
    Math.max(piecesValueLines.length, unitValueLines.length) * 14;

  ensureSpace(tableHeaderH + 54);
  drawTableHeader();
  let mainIdx = 0;
  let firstSegment = true;
  while (mainIdx < mainLines.length || firstSegment) {
    const availableH = y - BOTTOM_SAFE_Y;
    if (availableH < 48) {
      newPage();
      drawTableHeader();
      continue;
    }
    let sliceCount = Math.min(
      mainLines.length - mainIdx,
      Math.max(1, Math.floor((availableH - 26) / 15)),
    );
    const segmentHeight = (count: number) => {
      const isLast = mainIdx + count >= mainLines.length;
      return Math.max(
        54,
        16 + count * 15 + (isLast ? subLines.length * 12 + 4 : 0) + 10,
        firstSegment ? 16 + priceLinesH + 10 : 0,
      );
    };
    while (sliceCount > 1 && segmentHeight(sliceCount) > availableH) {
      sliceCount -= 1;
    }
    const slice = mainLines.slice(mainIdx, mainIdx + sliceCount);
    const isLast = mainIdx + sliceCount >= mainLines.length;
    const rowH = segmentHeight(sliceCount);
    page.drawRectangle({
      x: MARGIN_X,
      y: y - rowH,
      width: CONTENT_W,
      height: rowH,
      color: C_WHITE,
      borderColor,
      borderWidth: 1,
    });
    drawLines(slice, MARGIN_X + 14, y - 22, 11, bold, C_INK, 15);
    if (isLast && subLines.length) {
      drawLines(
        subLines,
        MARGIN_X + 14,
        y - 22 - slice.length * 15 - 2,
        8.5,
        regular,
        C_MUTED,
        12,
      );
    }
    if (firstSegment) {
      drawLines(
        piecesValueLines,
        0,
        y - 22,
        10,
        regular,
        C_INK,
        14,
        rightEdge - 92,
      );
      drawLines(
        unitValueLines,
        0,
        y - 22,
        10,
        regular,
        C_INK,
        14,
        rightEdge - 14,
      );
    }
    y -= rowH;
    mainIdx += sliceCount;
    firstSegment = false;
    if (mainIdx < mainLines.length) {
      newPage();
      drawTableHeader();
    }
  }
  y -= 24;

  // ---- Section helpers -------------------------------------------------------
  const sectionTitleLines = (title: string) =>
    wrapText(title, bold, 8.5, CONTENT_W - 10);
  const drawSectionTitle = (title: string) => {
    const lines = sectionTitleLines(title);
    page.drawRectangle({
      x: MARGIN_X,
      y: y - lines.length * 12,
      width: 3,
      height: lines.length * 12,
      color: accent,
    });
    drawLines(lines, MARGIN_X + 10, y - 10, 8.5, bold, C_INK, 12);
    y -= lines.length * 12 + 8;
  };
  const sectionTitleH = (title: string) =>
    sectionTitleLines(title).length * 12 + 8;

  // ---- Details (scope, inclusions and chosen conditions) ---------------------
  if (detailTexts.length) {
    ensureSpace(sectionTitleH(copyText.scopeTitle) + 16);
    drawSectionTitle(copyText.scopeTitle);
    for (const detail of detailTexts) {
      const lines = wrapText(detail, regular, 10, CONTENT_W - 28);
      lines.forEach((line, index) => {
        ensureSpace(16);
        if (index === 0) {
          page.drawText('•', {
            x: MARGIN_X + 10,
            y: y - 12,
            size: 10,
            font: regular,
            color: accent,
          });
        }
        if (line) {
          page.drawText(line, {
            x: MARGIN_X + 24,
            y: y - 12,
            size: 10,
            font: regular,
            color: C_INK,
          });
        }
        y -= 15.5;
      });
      y -= 5;
    }
    y -= 13;
  }

  // ---- Package options ---------------------------------------------------------
  if (packageTexts.length) {
    ensureSpace(sectionTitleH(copyText.packagesTitle) + 48);
    drawSectionTitle(copyText.packagesTitle);
    const badgeLines = wrapText(copyText.selectedLabel, bold, 7.5, 322);
    for (const option of packageTexts) {
      const labelLines = wrapText(option.label, bold, 10.5, 322);
      const totalLines = wrapText(option.totalFormatted, bold, 12, 138);
      let labelIdx = 0;
      let firstRowSegment = true;
      while (labelIdx < labelLines.length || firstRowSegment) {
        const availableH = y - BOTTOM_SAFE_Y;
        if (availableH < 44) {
          newPage();
          continue;
        }
        let sliceCount = Math.min(
          labelLines.length - labelIdx,
          Math.max(1, Math.floor((availableH - 26) / 15)),
        );
        const rowHeight = (count: number) => {
          const isLast = labelIdx + count >= labelLines.length;
          return Math.max(
            44,
            14 +
              count * 15 +
              (isLast && option.selected ? badgeLines.length * 11 + 3 : 0) +
              10,
            firstRowSegment ? 14 + totalLines.length * 16 + 10 : 0,
          );
        };
        while (sliceCount > 1 && rowHeight(sliceCount) > availableH) {
          sliceCount -= 1;
        }
        const slice = labelLines.slice(labelIdx, labelIdx + sliceCount);
        const isLast = labelIdx + sliceCount >= labelLines.length;
        const rowH = rowHeight(sliceCount);
        page.drawRectangle({
          x: MARGIN_X,
          y: y - rowH,
          width: CONTENT_W,
          height: rowH,
          color: option.selected ? cardBg : C_WHITE,
          borderColor: option.selected ? accent : borderColor,
          borderWidth: option.selected ? 1.25 : 1,
        });
        if (option.selected) {
          page.drawRectangle({
            x: MARGIN_X,
            y: y - rowH,
            width: 4,
            height: rowH,
            color: accent,
          });
        }
        drawLines(slice, MARGIN_X + 16, y - 22, 10.5, bold, C_INK, 15);
        if (isLast && option.selected) {
          drawLines(
            badgeLines,
            MARGIN_X + 16,
            y - 22 - slice.length * 15 - 1,
            7.5,
            bold,
            accent,
            11,
          );
        }
        if (firstRowSegment) {
          drawLines(totalLines, 0, y - 23, 12, bold, C_INK, 16, rightEdge - 16);
        }
        y -= rowH;
        labelIdx += sliceCount;
        firstRowSegment = false;
        if (labelIdx < labelLines.length) newPage();
      }
      y -= 8;
    }
    y -= 12;
  }

  // ---- Total ---------------------------------------------------------------------
  const boxW = 256;
  const boxX = rightEdge - boxW;
  const totalLabelLines = wrapText(
    copyText.totalInvestmentLabel,
    bold,
    7.5,
    boxW - 32,
  );
  let totalSize = 20;
  while (
    totalSize > 13 &&
    bold.widthOfTextAtSize(totalText, totalSize) > boxW - 32
  ) {
    totalSize -= 1;
  }
  const totalLines = wrapText(totalText, bold, totalSize, boxW - 32);
  const unitLineLines = unitLineText
    ? wrapText(unitLineText, regular, 8.5, boxW - 32)
    : [];
  const totalBaselineOffset = 18 + totalLabelLines.length * 10 + 14;
  const totalLastBaselineOffset =
    totalBaselineOffset + (totalLines.length - 1) * (totalSize + 4);
  const unitBaselineOffset = totalLastBaselineOffset + 17;
  const boxH = unitLineLines.length
    ? unitBaselineOffset + (unitLineLines.length - 1) * 12 + 15
    : totalLastBaselineOffset + 16;
  ensureSpace(boxH);
  page.drawRectangle({
    x: boxX,
    y: y - boxH,
    width: boxW,
    height: boxH,
    color: isMinimal ? cardBg : C_SURFACE,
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
  const totalLabelColor = isMinimal ? C_MUTED : C_MUTED_LIGHT;
  drawLines(totalLabelLines, boxX + 16, y - 18, 7.5, bold, totalLabelColor, 10);
  drawLines(
    totalLines,
    boxX + 16,
    y - totalBaselineOffset,
    totalSize,
    bold,
    isMinimal ? C_INK : C_ALABASTER,
    totalSize + 4,
  );
  drawLines(
    unitLineLines,
    boxX + 16,
    y - unitBaselineOffset,
    8.5,
    regular,
    totalLabelColor,
    12,
  );
  y -= boxH + 28;

  // ---- Free-text conditions ---------------------------------------------------------
  if (termsText) {
    ensureSpace(sectionTitleH(copyText.conditionsTitle) + 16);
    drawSectionTitle(copyText.conditionsTitle);
    for (const line of wrapText(termsText, regular, 10, CONTENT_W - 20)) {
      ensureSpace(16);
      if (line) {
        page.drawText(line, {
          x: MARGIN_X + 10,
          y: y - 12,
          size: 10,
          font: regular,
          color: C_INK,
        });
      }
      y -= 15.5;
    }
    y -= 12;
  }

  // ---- Approval strip ------------------------------------------------------------------
  const approvedLines = wrapText(copyText.approvedBy, regular, 8.5, 260);
  const approvalDateLines = wrapText(
    copyText.approvalDateLabel,
    regular,
    8.5,
    140,
  );
  const sigLabelH =
    Math.max(approvedLines.length, approvalDateLines.length) * 12;
  const sigY = Math.max(82, 54 + sigLabelH);
  if (y < sigY + 34) newPage();
  page.drawLine({
    start: { x: MARGIN_X, y: sigY + 14 },
    end: { x: MARGIN_X + 260, y: sigY + 14 },
    thickness: 0.75,
    color: borderColor,
  });
  drawLines(approvedLines, MARGIN_X, sigY, 8.5, regular, C_MUTED, 12);
  page.drawLine({
    start: { x: rightEdge - 140, y: sigY + 14 },
    end: { x: rightEdge, y: sigY + 14 },
    thickness: 0.75,
    color: borderColor,
  });
  drawLines(approvalDateLines, 0, sigY, 8.5, regular, C_MUTED, 12, rightEdge);

  // ---- Footers ----------------------------------------------------------------------------
  const allPages = doc.getPages();
  const footerBrand = sellerText
    ? s(
        `${sellerText} · ${copyText.validityFooterLabel}: ${validityText}`,
        regular,
      )
    : s(`${SITE_NAME} · ${PUBLIC_HOST}`, regular);
  const fitFooter = (text: string, maxWidth: number) => {
    let size = 8.5;
    let lines = wrapText(text, regular, size, maxWidth);
    while (size > 6.5 && lines.length > 2) {
      size -= 0.5;
      lines = wrapText(text, regular, size, maxWidth);
    }
    return { lines, size };
  };
  const brandFooter = fitFooter(footerBrand, 300);
  allPages.forEach((p, pageIdx) => {
    p.drawLine({
      start: { x: MARGIN_X, y: 46 },
      end: { x: rightEdge, y: 46 },
      thickness: 0.75,
      color: borderColor,
    });
    brandFooter.lines.forEach((line, index) => {
      p.drawText(line, {
        x: MARGIN_X,
        y: 30 - index * 11,
        size: brandFooter.size,
        font: regular,
        color: C_MUTED,
      });
    });
    const pageFooter = fitFooter(
      allPages.length > 1
        ? `${copyText.pageOfPages
            .replace('{current}', String(pageIdx + 1))
            .replace('{total}', String(allPages.length))} · ${issuedAt}`
        : `${issuedPrefix} ${issuedAt}`,
      190,
    );
    pageFooter.lines.forEach((line, index) => {
      const width = regular.widthOfTextAtSize(line, pageFooter.size);
      p.drawText(line, {
        x: rightEdge - width,
        y: 30 - index * 11,
        size: pageFooter.size,
        font: regular,
        color: C_MUTED,
      });
    });
  });

  const bytes = new Uint8Array(await doc.save());
  downloadBlob(
    new Blob([bytes], { type: 'application/pdf' }),
    'orcamento-pincel-guia.pdf',
  );
}
