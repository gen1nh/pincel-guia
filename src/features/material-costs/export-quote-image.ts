import type { ProposalFields } from '../../infrastructure/material-cost-draft-store';
import type { StudioLanguage } from '../../domain/i18n';
import { downloadBlob } from '../../infrastructure/file-io';
import {
  defaultQuoteExportCopy,
  resolveQuotePresentation,
  type QuoteExportCopy,
  type QuotePackageOption,
  type QuoteThemeId,
} from './quote-template';

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
) {
  const lines: string[] = [];
  for (const para of text.replaceAll('\r\n', '\n').split('\n')) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width > maxWidth) {
        if (current) lines.push(current);
        current = '';
        for (const character of word) {
          if (
            current &&
            ctx.measureText(current + character).width > maxWidth
          ) {
            lines.push(current);
            current = '';
          }
          current += character;
        }
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
  }
  return lines.length ? lines : [''];
}

async function loadImage(src: string): Promise<HTMLImageElement | undefined> {
  if (!src) return undefined;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(undefined);
    img.src = src;
  });
}

export async function exportQuoteImage({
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
  const accent = /^#[0-9a-f]{6}$/i.test(proposal.quoteAccent)
    ? proposal.quoteAccent
    : '#ff6b4a';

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

  const isStudio = theme === 'studio';
  const isEditorial = theme === 'editorial';
  const isMinimal = theme === 'minimal';

  const paper = isMinimal ? '#ffffff' : '#fbfaf7';
  const cardBg = isMinimal ? '#f6f7f9' : '#f3efe6';
  const border = isMinimal ? '#dde1e7' : '#e2ddd2';
  const ink = '#17171a';
  const muted = '#58554e';
  const darkSurface = '#141418';
  const alabaster = '#f3efe6';
  const mutedLight = '#b7b3ab';

  const width = 1080;
  const padX = 72;
  const contentW = width - padX * 2;

  const logoImg = proposal.quoteLogo
    ? await loadImage(proposal.quoteLogo)
    : undefined;

  // Fonts used both for measuring and drawing, so heights never clip text.
  const sellerFont = isEditorial
    ? 'italic 400 34px "Instrument Serif", Georgia, serif'
    : '700 32px "Instrument Sans", system-ui, sans-serif';
  const subtitleFont = '400 20px "Instrument Sans", system-ui, sans-serif';
  const eyebrowFont = '700 17px "Instrument Sans", system-ui, sans-serif';
  const titleFont = isEditorial
    ? 'italic 400 40px "Instrument Serif", Georgia, serif'
    : '700 38px "Instrument Sans", system-ui, sans-serif';
  const metaLabelFont = '700 15px "Instrument Sans", system-ui, sans-serif';
  const metaFont = '700 22px "Instrument Sans", system-ui, sans-serif';
  const tableHeaderFont = '700 16px "Instrument Sans", system-ui, sans-serif';
  const projectFont = '700 25px "Instrument Sans", system-ui, sans-serif';
  const scopeFont = '400 19px "Instrument Sans", system-ui, sans-serif';
  const priceFont = '500 22px "JetBrains Mono", monospace';
  const sectionTitleFont = '700 17px "Instrument Sans", system-ui, sans-serif';
  const bodyFont = '400 22px "Instrument Sans", system-ui, sans-serif';
  const packageLabelFont = '700 23px "Instrument Sans", system-ui, sans-serif';
  const badgeFont = '700 15px "Instrument Sans", system-ui, sans-serif';
  const packageTotalFont = '700 26px "JetBrains Mono", monospace';
  const totalLabelFont = '700 15px "Instrument Sans", system-ui, sans-serif';
  const unitLineFont = '400 17px "Instrument Sans", system-ui, sans-serif';
  const footerFont = '400 17px "Instrument Sans", system-ui, sans-serif';

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d')!;
  const measure = (font: string, text: string, maxWidth: number) => {
    mCtx.font = font;
    return wrapCanvasText(mCtx, text, maxWidth);
  };

  // Header
  const sellerLines = view.seller ? measure(sellerFont, view.seller, 500) : [];
  const subtitleLines = measure(subtitleFont, view.subtitle, 500);
  const contactLines = view.contact
    ? measure(subtitleFont, view.contact, 500)
    : [];
  const eyebrowLines = measure(
    eyebrowFont,
    view.copy.docEyebrow.toUpperCase(),
    300,
  );
  const titleLines = measure(titleFont, view.copy.docTitle, 300);
  const brandH =
    sellerLines.length * 38 +
    subtitleLines.length * 26 +
    contactLines.length * 26;
  const rightH = eyebrowLines.length * 22 + titleLines.length * 46;
  const logoSize = 72;
  const logoY = 61;
  const headerH = Math.max(
    isStudio ? 210 : 190,
    logoY + Math.max(logoSize, brandH, rightH) + 36,
  );

  // Client / issuer / validity panel. Empty values show a neutral dash,
  // never an invented seller or client.
  const metaCols = [
    {
      label: view.copy.forClient.toUpperCase(),
      value: view.client || '—',
      x: padX + 28,
      w: 300,
    },
    {
      label: view.copy.issuer.toUpperCase(),
      value: view.seller || '—',
      x: padX + 360,
      w: 300,
    },
    {
      label: view.copy.validity.toUpperCase(),
      value: view.validity,
      x: padX + 690,
      w: 218,
    },
  ].map((col) => ({
    ...col,
    labelLines: measure(metaLabelFont, col.label, col.w),
    valueLines: measure(metaFont, col.value, col.w),
  }));
  const metaH = Math.max(
    ...metaCols.map(
      (col) => 65 + col.labelLines.length * 20 + col.valueLines.length * 29,
    ),
  );

  // Service row
  const serviceHeaderLines = measure(
    tableHeaderFont,
    view.copy.colService.toUpperCase(),
    470,
  );
  const piecesHeaderLines = measure(
    tableHeaderFont,
    view.copy.colPieces.toUpperCase(),
    150,
  );
  const unitHeaderLines = measure(
    tableHeaderFont,
    view.copy.unitHeader.toUpperCase(),
    170,
  );
  const tableHeaderH =
    Math.max(
      serviceHeaderLines.length,
      piecesHeaderLines.length,
      unitHeaderLines.length,
    ) *
      20 +
    32;
  const scopeSub = `${view.copy.customOrderPrefix} · ${view.piecesLabel}`;
  const mainLines = measure(projectFont, view.project || scopeSub, 470);
  const subLines = view.project ? measure(scopeFont, scopeSub, 470) : [];
  const piecesValueLines = measure(
    priceFont,
    `${view.pieces} ${view.copy.perUnitShort}`,
    150,
  );
  const unitValueLines = measure(priceFont, view.unitFormatted, 170);
  const rowH = Math.max(
    106,
    42 +
      (mainLines.length - 1) * 34 +
      (subLines.length ? 30 + (subLines.length - 1) * 24 : 0) +
      30,
    44 +
      (Math.max(piecesValueLines.length, unitValueLines.length) - 1) * 28 +
      30,
  );

  // Details (scope, inclusions and chosen conditions)
  const detailBlocks = view.details.map((line) =>
    measure(bodyFont, line, contentW - 54),
  );
  const scopeTitleLines = detailBlocks.length
    ? measure(
        sectionTitleFont,
        view.copy.scopeTitle.toUpperCase(),
        contentW - 18,
      )
    : [];
  const detailsH = detailBlocks.length
    ? scopeTitleLines.length * 22 +
      28 +
      detailBlocks.reduce((sum, lines) => sum + lines.length * 32 + 10, 0) -
      10
    : 0;

  // Package options
  const packageBlocks = view.packages.map((option) => {
    const labelLines = measure(packageLabelFont, option.label, 560);
    const badgeLines = option.selected
      ? measure(badgeFont, view.copy.selectedLabel.toUpperCase(), 560)
      : [];
    const totalLines = measure(packageTotalFont, option.totalFormatted, 300);
    const rowHeight = Math.max(
      84,
      42 +
        (labelLines.length - 1) * 30 +
        (badgeLines.length ? 30 + (badgeLines.length - 1) * 20 : 0) +
        28,
      46 + (totalLines.length - 1) * 32 + 28,
    );
    return { option, labelLines, badgeLines, totalLines, rowHeight };
  });
  const packagesTitleLines = packageBlocks.length
    ? measure(
        sectionTitleFont,
        view.copy.packagesTitle.toUpperCase(),
        contentW - 18,
      )
    : [];
  const packagesH = packageBlocks.length
    ? packagesTitleLines.length * 22 +
      28 +
      packageBlocks.reduce((sum, block) => sum + block.rowHeight + 14, 0) -
      14
    : 0;

  // Total box
  const boxW = 480;
  const totalLabelLines = measure(
    totalLabelFont,
    view.copy.totalInvestmentLabel.toUpperCase(),
    boxW - 56,
  );
  let totalSize = 38;
  mCtx.font = `700 ${totalSize}px "JetBrains Mono", monospace`;
  while (
    totalSize > 24 &&
    mCtx.measureText(view.totalFormatted).width > boxW - 56
  ) {
    totalSize -= 2;
    mCtx.font = `700 ${totalSize}px "JetBrains Mono", monospace`;
  }
  const totalFont = `700 ${totalSize}px "JetBrains Mono", monospace`;
  const totalLines = measure(totalFont, view.totalFormatted, boxW - 56);
  const unitLineLines = view.unitSummaryLine
    ? measure(unitLineFont, view.unitSummaryLine, boxW - 56)
    : [];
  const totalBaselineOffset = 64 + totalLabelLines.length * 20;
  const totalLastBaselineOffset =
    totalBaselineOffset + (totalLines.length - 1) * (totalSize + 8);
  const unitBaselineOffset = totalLastBaselineOffset + 30;
  const totalBoxH = unitLineLines.length
    ? unitBaselineOffset + (unitLineLines.length - 1) * 22 + 24
    : totalLastBaselineOffset + 28;

  // Free-text conditions
  const termsLines = view.terms
    ? measure(bodyFont, view.terms, contentW - 36)
    : [];
  const conditionsTitleLines = termsLines.length
    ? measure(
        sectionTitleFont,
        view.copy.conditionsTitle.toUpperCase(),
        contentW - 18,
      )
    : [];
  const termsH = termsLines.length
    ? conditionsTitleLines.length * 22 + 28 + termsLines.length * 32 + 28
    : 0;

  // Footer
  const generatedLines = measure(footerFont, view.copy.generatedFooter, 500);
  const issuedLines = measure(
    footerFont,
    `${view.copy.issuedAtPrefix} ${view.issuedAt}`,
    380,
  );
  const footerH = 64 + Math.max(generatedLines.length, issuedLines.length) * 24;

  const totalHeight =
    headerH +
    40 +
    metaH +
    40 +
    tableHeaderH +
    rowH +
    34 +
    (detailsH ? detailsH + 42 : 0) +
    (packagesH ? packagesH + 42 : 0) +
    totalBoxH +
    42 +
    termsH +
    footerH;
  if (totalHeight > 30000) {
    throw new RangeError(
      'A proposta ficou longa demais para exportar como imagem. Exporte em PDF ou reduza os textos.',
    );
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = totalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, width, totalHeight);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, width, 8);

  if (isStudio) {
    ctx.fillStyle = '#0e0e11';
    ctx.fillRect(0, 8, width, headerH - 8);
  } else {
    ctx.strokeStyle = border;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(padX, headerH);
    ctx.lineTo(width - padX, headerH);
    ctx.stroke();
  }

  const logoX = padX;
  if (logoImg) {
    const ratio = Math.min(
      logoSize / logoImg.naturalWidth,
      logoSize / logoImg.naturalHeight,
    );
    const dw = logoImg.naturalWidth * ratio;
    const dh = logoImg.naturalHeight * ratio;
    ctx.drawImage(
      logoImg,
      logoX + (logoSize - dw) / 2,
      logoY + (logoSize - dh) / 2,
      dw,
      dh,
    );
  } else {
    ctx.fillStyle = isStudio ? accent : isEditorial ? ink : cardBg;
    if (isEditorial) {
      ctx.beginPath();
      ctx.arc(
        logoX + logoSize / 2,
        logoY + logoSize / 2,
        logoSize / 2,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    } else {
      ctx.fillRect(logoX, logoY, logoSize, logoSize);
      if (isMinimal) {
        ctx.strokeStyle = border;
        ctx.lineWidth = 2;
        ctx.strokeRect(logoX, logoY, logoSize, logoSize);
      }
    }
    if (view.initials) {
      ctx.fillStyle = isStudio ? '#0e0e11' : isEditorial ? alabaster : ink;
      ctx.font = '700 25px "Instrument Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        view.initials,
        logoX + logoSize / 2,
        logoY + logoSize / 2 + 1,
      );
    }
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const brandX = logoX + logoSize + 24;
  let brandBaseline = logoY + (sellerLines.length ? 30 : 24);
  ctx.fillStyle = isStudio ? alabaster : ink;
  ctx.font = sellerFont;
  sellerLines.forEach((line, index) =>
    ctx.fillText(line, brandX, brandBaseline + index * 38),
  );
  brandBaseline += sellerLines.length * 38 - (sellerLines.length ? 8 : 0);
  ctx.fillStyle = isStudio ? mutedLight : muted;
  ctx.font = subtitleFont;
  subtitleLines.forEach((line, index) =>
    ctx.fillText(line, brandX, brandBaseline + index * 26),
  );
  brandBaseline += subtitleLines.length * 26;
  contactLines.forEach((line, index) =>
    ctx.fillText(line, brandX, brandBaseline + index * 26),
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = isMinimal || isEditorial ? muted : accent;
  ctx.font = eyebrowFont;
  eyebrowLines.forEach((line, index) =>
    ctx.fillText(line, width - padX, logoY + 20 + index * 22),
  );
  ctx.fillStyle = isStudio ? alabaster : ink;
  ctx.font = titleFont;
  const titleBaseline = logoY + 20 + eyebrowLines.length * 22 + 28;
  titleLines.forEach((line, index) =>
    ctx.fillText(line, width - padX, titleBaseline + index * 46),
  );

  const drawSectionTitle = (lines: string[], topY: number) => {
    ctx.fillStyle = accent;
    ctx.fillRect(padX, topY, 6, lines.length * 22);
    ctx.fillStyle = ink;
    ctx.font = sectionTitleFont;
    ctx.textAlign = 'left';
    lines.forEach((line, index) =>
      ctx.fillText(line, padX + 18, topY + 18 + index * 22),
    );
    return topY + lines.length * 22 + 28;
  };

  let y = headerH + 40;
  ctx.fillStyle = cardBg;
  ctx.fillRect(padX, y, contentW, metaH);
  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  ctx.strokeRect(padX, y, contentW, metaH);
  ctx.textAlign = 'left';
  for (const col of metaCols) {
    ctx.fillStyle = muted;
    ctx.font = metaLabelFont;
    col.labelLines.forEach((line, index) =>
      ctx.fillText(line, col.x, y + 40 + index * 20),
    );
    ctx.fillStyle = ink;
    ctx.font = metaFont;
    const valueBaseline = y + 58 + col.labelLines.length * 20;
    col.valueLines.forEach((line, index) =>
      ctx.fillText(line, col.x, valueBaseline + index * 29),
    );
  }

  y += metaH + 40;
  ctx.fillStyle = isMinimal ? cardBg : '#1c1c20';
  ctx.fillRect(padX, y, contentW, tableHeaderH);
  if (isMinimal) {
    ctx.strokeStyle = border;
    ctx.strokeRect(padX, y, contentW, tableHeaderH);
  }
  ctx.fillStyle = isMinimal ? ink : alabaster;
  ctx.font = tableHeaderFont;
  ctx.textAlign = 'left';
  serviceHeaderLines.forEach((line, index) =>
    ctx.fillText(line, padX + 26, y + 32 + index * 20),
  );
  ctx.textAlign = 'right';
  piecesHeaderLines.forEach((line, index) =>
    ctx.fillText(line, width - padX - 205, y + 32 + index * 20),
  );
  unitHeaderLines.forEach((line, index) =>
    ctx.fillText(line, width - padX - 24, y + 32 + index * 20),
  );

  y += tableHeaderH;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(padX, y, contentW, rowH);
  ctx.strokeStyle = border;
  ctx.strokeRect(padX, y, contentW, rowH);
  ctx.textAlign = 'left';
  ctx.fillStyle = ink;
  ctx.font = projectFont;
  mainLines.forEach((line, index) =>
    ctx.fillText(line, padX + 26, y + 42 + index * 34),
  );
  ctx.fillStyle = muted;
  ctx.font = scopeFont;
  const subBaseline = y + 42 + mainLines.length * 34;
  subLines.forEach((line, index) =>
    ctx.fillText(line, padX + 26, subBaseline + index * 24),
  );
  ctx.textAlign = 'right';
  ctx.fillStyle = ink;
  ctx.font = priceFont;
  piecesValueLines.forEach((line, index) =>
    ctx.fillText(line, width - padX - 205, y + 44 + index * 28),
  );
  unitValueLines.forEach((line, index) =>
    ctx.fillText(line, width - padX - 24, y + 44 + index * 28),
  );
  y += rowH + 34;

  if (detailBlocks.length) {
    let detailY = drawSectionTitle(scopeTitleLines, y);
    ctx.font = bodyFont;
    for (const lines of detailBlocks) {
      lines.forEach((line, index) => {
        if (index === 0) {
          ctx.fillStyle = accent;
          ctx.textAlign = 'left';
          ctx.fillText('•', padX + 18, detailY + 22);
        }
        ctx.fillStyle = ink;
        ctx.textAlign = 'left';
        if (line) ctx.fillText(line, padX + 42, detailY + 22);
        detailY += 32;
      });
      detailY += 10;
    }
    y += detailsH + 42;
  }

  if (packageBlocks.length) {
    let packageY = drawSectionTitle(packagesTitleLines, y);
    for (const block of packageBlocks) {
      const { option } = block;
      ctx.fillStyle = option.selected ? cardBg : '#ffffff';
      ctx.fillRect(padX, packageY, contentW, block.rowHeight);
      ctx.strokeStyle = option.selected ? accent : border;
      ctx.lineWidth = option.selected ? 3 : 2;
      ctx.strokeRect(padX, packageY, contentW, block.rowHeight);
      if (option.selected) {
        ctx.fillStyle = accent;
        ctx.fillRect(padX, packageY, 8, block.rowHeight);
      }
      ctx.textAlign = 'left';
      ctx.fillStyle = ink;
      ctx.font = packageLabelFont;
      block.labelLines.forEach((line, index) =>
        ctx.fillText(line, padX + 28, packageY + 42 + index * 30),
      );
      ctx.fillStyle = accent;
      ctx.font = badgeFont;
      const badgeBaseline = packageY + 42 + block.labelLines.length * 30;
      block.badgeLines.forEach((line, index) =>
        ctx.fillText(line, padX + 28, badgeBaseline + index * 20),
      );
      ctx.textAlign = 'right';
      ctx.fillStyle = ink;
      ctx.font = packageTotalFont;
      block.totalLines.forEach((line, index) =>
        ctx.fillText(line, width - padX - 28, packageY + 46 + index * 32),
      );
      packageY += block.rowHeight + 14;
    }
    y += packagesH + 42;
  }

  const boxX = width - padX - boxW;
  ctx.fillStyle = isMinimal ? cardBg : darkSurface;
  ctx.fillRect(boxX, y, boxW, totalBoxH);
  if (isMinimal) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 2;
    ctx.strokeRect(boxX, y, boxW, totalBoxH);
  }
  ctx.fillStyle = accent;
  ctx.fillRect(boxX, y, 8, totalBoxH);
  ctx.textAlign = 'left';
  ctx.fillStyle = isMinimal ? muted : mutedLight;
  ctx.font = totalLabelFont;
  totalLabelLines.forEach((line, index) =>
    ctx.fillText(line, boxX + 28, y + 36 + index * 20),
  );
  ctx.fillStyle = isMinimal ? ink : alabaster;
  ctx.font = totalFont;
  totalLines.forEach((line, index) =>
    ctx.fillText(
      line,
      boxX + 28,
      y + totalBaselineOffset + index * (totalSize + 8),
    ),
  );
  ctx.fillStyle = isMinimal ? muted : mutedLight;
  ctx.font = unitLineFont;
  unitLineLines.forEach((line, index) =>
    ctx.fillText(line, boxX + 28, y + unitBaselineOffset + index * 22),
  );
  y += totalBoxH + 42;

  if (termsLines.length) {
    let termsY = drawSectionTitle(conditionsTitleLines, y);
    ctx.fillStyle = ink;
    ctx.font = bodyFont;
    ctx.textAlign = 'left';
    termsLines.forEach((line) => {
      if (line) ctx.fillText(line, padX + 18, termsY + 22);
      termsY += 32;
    });
    y += termsH;
  }

  const footerLineY = y + 22;
  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX, footerLineY);
  ctx.lineTo(width - padX, footerLineY);
  ctx.stroke();
  ctx.fillStyle = muted;
  ctx.font = footerFont;
  ctx.textAlign = 'left';
  generatedLines.forEach((line, index) =>
    ctx.fillText(line, padX, footerLineY + 36 + index * 24),
  );
  ctx.textAlign = 'right';
  issuedLines.forEach((line, index) =>
    ctx.fillText(line, width - padX, footerLineY + 36 + index * 24),
  );

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/png'),
  );
  if (!blob) throw new Error('Falha ao gerar imagem PNG');
  downloadBlob(blob, 'orcamento-whatsapp.png');
}
