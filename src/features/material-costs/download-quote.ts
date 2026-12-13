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
  studioInitials,
  type QuoteThemeId,
} from './quote-template';

const SHEET: [number, number] = [595, 842];
const MARGIN_X = 44;
const CONTENT_W = SHEET[0] - MARGIN_X * 2;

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

function formatTodayPtBr() {
  const now = new Date();
  const d = String(now.getDate()).padStart(2, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const y = now.getFullYear();
  return `${d}/${m}/${y}`;
}

export async function downloadQuote(
  proposal: ProposalFields,
  pieces: number,
  total: string,
  unitTotal?: string,
) {
  const theme: QuoteThemeId =
    proposal.quoteTheme === 'studio' || proposal.quoteTheme === 'minimal'
      ? proposal.quoteTheme
      : 'editorial';
  const accent = hexToRgb(proposal.quoteAccent || '#ff6b4a');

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
  const sellerText = sanitize(rawSeller || 'Ateliê Responsável', bold);
  const contactText = proposal.contact.trim()
    ? sanitize(proposal.contact.trim(), regular)
    : 'Impressão 3D, pintura e modelagem sob encomenda';
  const clientText = sanitize(proposal.client.trim() || 'Não informado', bold);
  const projectText = sanitize(
    proposal.project.trim() || 'Serviço de pintura',
    bold,
  );
  const totalText = sanitize(total, bold);
  const unitText = sanitize(unitTotal ?? total, regular);
  const termsText = proposal.terms.trim()
    ? sanitize(proposal.terms.trim(), regular)
    : '';
  const validityText = proposal.validity
    ? proposal.validity.split('-').reverse().join('/')
    : 'Sob consulta';
  const issuedAt = formatTodayPtBr();
  const piecesLabel = `${pieces} ${pieces === 1 ? 'peça' : 'peças'}`;
  const initials = sanitize(studioInitials(rawSeller || 'OR'), bold);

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

    // Studio logo or monogram badge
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
      'PROPOSTA COMERCIAL',
      rightEdge,
      headerY + 72,
      8,
      bold,
      accent,
    );
    drawRight(
      page,
      'Orçamento',
      rightEdge,
      headerY + 49,
      21,
      bold,
      C_ALABASTER,
    );
    drawRight(
      page,
      `Emitido em ${issuedAt}`,
      rightEdge,
      headerY + 32,
      8.5,
      regular,
      C_MUTED_LIGHT,
    );
    y = headerY - 24;
  } else {
    // Editorial or Minimal clean light header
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
        width: 34,
        height: 34,
        color: cardBg,
        borderColor,
        borderWidth: 1,
      });
      const initW = bold.widthOfTextAtSize(initials, 12);
      page.drawText(initials, {
        x: MARGIN_X + (34 - initW) / 2,
        y: topY - 17,
        size: 12,
        font: bold,
        color: accent,
      });
    }

    page.drawText(sellerText.slice(0, 32), {
      x: MARGIN_X + 46,
      y: topY - 10,
      size: 16,
      font: isEditorial ? italic : bold,
      color: C_INK,
    });
    page.drawText(contactText.slice(0, 48), {
      x: MARGIN_X + 46,
      y: topY - 26,
      size: 9,
      font: regular,
      color: C_MUTED,
    });

    drawRight(page, 'PROPOSTA', rightEdge, topY - 4, 8, bold, accent);
    drawRight(
      page,
      'Orçamento',
      rightEdge,
      topY - 25,
      20,
      isEditorial ? italic : bold,
      C_INK,
    );
    drawRight(
      page,
      `Emitido em ${issuedAt}`,
      rightEdge,
      topY - 40,
      8.5,
      regular,
      C_MUTED,
    );

    const ruleY = topY - 54;
    page.drawLine({
      start: { x: MARGIN_X, y: ruleY },
      end: { x: rightEdge, y: ruleY },
      thickness: 1,
      color: borderColor,
    });
    y = ruleY - 20;
  }

  // Parties & Schedule Strip (Cliente / Responsável / Validade)
  const metaH = 54;
  page.drawRectangle({
    x: MARGIN_X,
    y: y - metaH,
    width: CONTENT_W,
    height: metaH,
    color: cardBg,
    borderColor,
    borderWidth: 1,
  });

  const col1X = MARGIN_X + 14;
  const col2X = MARGIN_X + 204;
  const col3X = MARGIN_X + 392;
  page.drawText('PARA O CLIENTE', {
    x: col1X,
    y: y - 18,
    size: 7.5,
    font: bold,
    color: C_MUTED,
  });
  page.drawText(clientText.slice(0, 30), {
    x: col1X,
    y: y - 36,
    size: 10.5,
    font: bold,
    color: C_INK,
  });

  page.drawText('EMISSOR', {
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

  page.drawText('VALIDADE', {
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

  // Deliverables Table
  y -= metaH + 22;
  const thH = 26;
  page.drawRectangle({
    x: MARGIN_X,
    y: y - thH,
    width: CONTENT_W,
    height: thH,
    color: isMinimal ? cardBg : C_SURFACE,
    borderColor: isMinimal ? borderColor : undefined,
    borderWidth: isMinimal ? 1 : 0,
  });
  const thTextColor = isMinimal ? C_INK : C_ALABASTER;
  page.drawText('DESCRIÇÃO DO PROJETO', {
    x: MARGIN_X + 14,
    y: y - 17,
    size: 8,
    font: bold,
    color: thTextColor,
  });
  drawRight(page, 'QTD.', rightEdge - 172, y - 17, 8, bold, thTextColor);
  drawRight(page, 'UNITÁRIO', rightEdge - 92, y - 17, 8, bold, thTextColor);
  drawRight(page, 'TOTAL', rightEdge - 14, y - 17, 8, bold, thTextColor);

  y -= thH;

  const projLines = wrapParagraphs(projectText, bold, 11, 236);
  const scopeSub = `Item sob encomenda · ${piecesLabel}`;
  const rowH = Math.max(54, projLines.length * 15 + 32);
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
  for (const line of projLines) {
    page.drawText(line, {
      x: MARGIN_X + 14,
      y: lineY,
      size: 11,
      font: bold,
      color: C_INK,
    });
    lineY -= 15;
  }
  page.drawText(scopeSub, {
    x: MARGIN_X + 14,
    y: lineY - 2,
    size: 8.5,
    font: regular,
    color: C_MUTED,
  });

  drawRight(page, `${pieces} un.`, rightEdge - 172, y - 22, 10, regular, C_INK);
  drawRight(page, unitText, rightEdge - 92, y - 22, 10, regular, C_INK);
  drawRight(page, totalText, rightEdge - 14, y - 22, 11, bold, C_INK);

  y -= rowH + 20;

  // Investment Summary Box
  const boxW = 256;
  const boxH = pieces > 1 ? 74 : 58;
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
  page.drawText('TOTAL DO INVESTIMENTO', {
    x: boxX + 16,
    y: y - 18,
    size: 7.5,
    font: bold,
    color: totalBoxLabel,
  });
  page.drawText(totalText, {
    x: boxX + 16,
    y: y - 42,
    size: 20,
    font: bold,
    color: totalBoxInk,
  });
  if (pieces > 1) {
    page.drawText(`${pieces} × ${unitText} por unidade`, {
      x: boxX + 16,
      y: y - 59,
      size: 9,
      font: regular,
      color: totalBoxLabel,
    });
  }

  y -= boxH + 28;

  // Conditions / Terms section
  if (termsText) {
    const termsLines = wrapParagraphs(termsText, regular, 10, CONTENT_W - 22);
    if (y < 120) {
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
    page.drawText('PRAZO, PAGAMENTO E CONDIÇÕES', {
      x: MARGIN_X + 10,
      y: y - 10,
      size: 8.5,
      font: bold,
      color: C_INK,
    });
    y -= 28;
    for (const line of termsLines) {
      if (y < 105) {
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

  // Client Approval Strip above footer when room exists (or on clean final sheet)
  if (y < 130) {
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
    proposal.client.trim() ? `De acordo · ${clientText.slice(0, 32)}` : 'Aceite do cliente',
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
  drawRight(page, 'Data de aprovação', rightEdge, sigY, 8.5, regular, C_MUTED);

  // Subtle artist-first footers across pages
  const allPages = doc.getPages();
  allPages.forEach((p, idx) => {
    p.drawLine({
      start: { x: MARGIN_X, y: 46 },
      end: { x: rightEdge, y: 46 },
      thickness: 0.75,
      color: borderColor,
    });
    const footerBrand = rawSeller
      ? `${sellerText.slice(0, 38)} · Válido até ${validityText}`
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
        ? `Página ${idx + 1} de ${allPages.length}`
        : `Emitido em ${issuedAt}`,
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
