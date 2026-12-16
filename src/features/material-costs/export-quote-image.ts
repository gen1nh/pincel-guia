import type { ProposalFields } from '../../infrastructure/material-cost-draft-store';
import type { StudioLanguage } from '../../domain/i18n';
import { downloadBlob } from '../../infrastructure/file-io';
import {
  defaultQuoteExportCopy,
  resolveQuotePresentation,
  type QuoteExportCopy,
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
    for (const word of para.split(' ')) {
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
  return lines;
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

  // Measure height first on temporary canvas
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d')!;
  mCtx.font = '700 26px "Instrument Sans", system-ui, sans-serif';
  const projLines = wrapCanvasText(mCtx, view.project, 470);
  mCtx.font = '400 22px "Instrument Sans", system-ui, sans-serif';
  const termsLines = view.terms
    ? wrapCanvasText(mCtx, view.terms, contentW - 36)
    : [];

  const sellerFont = isEditorial
    ? 'italic 400 34px "Instrument Serif", Georgia, serif'
    : '700 32px "Instrument Sans", system-ui, sans-serif';
  const contactFont = '400 20px "Instrument Sans", system-ui, sans-serif';
  const metaFont = '700 22px "Instrument Sans", system-ui, sans-serif';
  mCtx.font = sellerFont;
  const sellerLines = wrapCanvasText(mCtx, view.seller, 625);
  mCtx.font = contactFont;
  const contactLines = wrapCanvasText(mCtx, view.contact, 625);
  mCtx.font = metaFont;
  const metaCols = [
    {
      label: view.copy.forClient.toUpperCase(),
      lines: wrapCanvasText(mCtx, view.client, 300),
      x: padX + 28,
    },
    {
      label: view.copy.issuer.toUpperCase(),
      lines: wrapCanvasText(mCtx, view.seller, 300),
      x: padX + 360,
    },
    {
      label: view.copy.validity.toUpperCase(),
      lines: wrapCanvasText(mCtx, view.validity, 218),
      x: padX + 690,
    },
  ];
  const headerH = Math.max(
    isStudio ? 210 : 190,
    116 + sellerLines.length * 38 + contactLines.length * 26,
  );
  const metaH =
    114 + (Math.max(...metaCols.map(({ lines }) => lines.length)) - 1) * 29;
  const rowH = Math.max(106, projLines.length * 34 + 62);
  const totalBoxH = pieces > 1 ? 136 : 108;
  const termsH = termsLines.length ? 54 + termsLines.length * 32 + 28 : 0;
  const footerH = 88;
  const totalHeight =
    headerH +
    40 +
    metaH +
    40 +
    52 +
    rowH +
    34 +
    totalBoxH +
    42 +
    termsH +
    footerH;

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

  const logoSize = 72;
  const logoX = padX;
  const logoY = 61;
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
    ctx.fillStyle = isStudio ? '#0e0e11' : isEditorial ? alabaster : ink;
    ctx.font = '700 25px "Instrument Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(view.initials, logoX + logoSize / 2, logoY + logoSize / 2 + 1);
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = isStudio ? alabaster : ink;
  ctx.font = sellerFont;
  const brandX = logoX + logoSize + 24;
  sellerLines.forEach((line, index) =>
    ctx.fillText(line, brandX, logoY + 30 + index * 38),
  );
  ctx.fillStyle = isStudio ? mutedLight : muted;
  ctx.font = contactFont;
  contactLines.forEach((line, index) =>
    ctx.fillText(
      line,
      brandX,
      logoY + 22 + sellerLines.length * 38 + index * 26,
    ),
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = isMinimal || isEditorial ? muted : accent;
  ctx.font = '700 17px "Instrument Sans", system-ui, sans-serif';
  ctx.fillText(view.copy.docEyebrow.toUpperCase(), width - padX, logoY + 20);

  ctx.fillStyle = isStudio ? alabaster : ink;
  ctx.font = isEditorial
    ? 'italic 400 40px "Instrument Serif", Georgia, serif'
    : '700 38px "Instrument Sans", system-ui, sans-serif';
  ctx.fillText(view.copy.docTitle, width - padX, logoY + 62);

  let y = headerH + 40;
  ctx.fillStyle = cardBg;
  ctx.fillRect(padX, y, contentW, metaH);
  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  ctx.strokeRect(padX, y, contentW, metaH);

  ctx.textAlign = 'left';
  for (const { label, lines, x } of metaCols) {
    ctx.fillStyle = muted;
    ctx.font = '700 15px "Instrument Sans", system-ui, sans-serif';
    ctx.fillText(label, x, y + 40);
    ctx.fillStyle = ink;
    ctx.font = metaFont;
    lines.forEach((line, index) => ctx.fillText(line, x, y + 78 + index * 29));
  }

  y += metaH + 40;
  ctx.fillStyle = isMinimal ? cardBg : '#1c1c20';
  ctx.fillRect(padX, y, contentW, 52);
  if (isMinimal) ctx.strokeRect(padX, y, contentW, 52);

  ctx.fillStyle = isMinimal ? ink : alabaster;
  ctx.font = '700 16px "Instrument Sans", system-ui, sans-serif';
  ctx.fillText(view.copy.colService.toUpperCase(), padX + 26, y + 32);
  ctx.textAlign = 'right';
  ctx.fillText(view.copy.colPieces.toUpperCase(), width - padX - 360, y + 32);
  ctx.fillText(
    (view.copy.unitHeader ?? 'UNIT.').toUpperCase(),
    width - padX - 205,
    y + 32,
  );
  ctx.fillText(view.copy.colTotal.toUpperCase(), width - padX - 24, y + 32);

  y += 52;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(padX, y, contentW, rowH);
  ctx.strokeStyle = border;
  ctx.strokeRect(padX, y, contentW, rowH);

  ctx.textAlign = 'left';
  ctx.fillStyle = ink;
  ctx.font = '700 25px "Instrument Sans", system-ui, sans-serif';
  let ly = y + 42;
  for (const line of projLines) {
    ctx.fillText(line, padX + 26, ly);
    ly += 34;
  }
  ctx.fillStyle = muted;
  ctx.font = '400 19px "Instrument Sans", system-ui, sans-serif';
  ctx.fillText(
    `${view.copy.customOrderPrefix} · ${view.piecesLabel}`,
    padX + 26,
    ly + 4,
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = ink;
  ctx.font = '500 22px "JetBrains Mono", monospace';
  ctx.fillText(
    `${pieces} ${view.copy.perUnitShort ?? 'un.'}`,
    width - padX - 360,
    y + 44,
  );
  ctx.fillText(view.unitFormatted, width - padX - 205, y + 44);
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.fillText(view.totalFormatted, width - padX - 24, y + 44);

  y += rowH + 34;
  const boxW = 480;
  const boxX = width - padX - boxW;
  ctx.fillStyle = isMinimal ? cardBg : darkSurface;
  ctx.fillRect(boxX, y, boxW, totalBoxH);
  if (isMinimal) ctx.strokeRect(boxX, y, boxW, totalBoxH);
  ctx.fillStyle = accent;
  ctx.fillRect(boxX, y, 8, totalBoxH);

  ctx.textAlign = 'left';
  ctx.fillStyle = isMinimal ? muted : mutedLight;
  ctx.font = '700 15px "Instrument Sans", system-ui, sans-serif';
  ctx.fillText(
    (view.copy.totalInvestmentLabel ?? 'TOTAL DO INVESTIMENTO').toUpperCase(),
    boxX + 28,
    y + 36,
  );

  ctx.fillStyle = isMinimal ? ink : alabaster;
  ctx.font = '700 38px "JetBrains Mono", monospace';
  ctx.fillText(view.totalFormatted, boxX + 28, y + 84);

  if (view.unitSummaryLine) {
    ctx.fillStyle = isMinimal ? muted : mutedLight;
    ctx.font = '400 17px "Instrument Sans", system-ui, sans-serif';
    ctx.fillText(view.unitSummaryLine, boxX + 28, y + 114);
  }

  y += totalBoxH + 42;

  if (termsLines.length) {
    ctx.fillStyle = accent;
    ctx.fillRect(padX, y, 6, 22);
    ctx.fillStyle = ink;
    ctx.font = '700 17px "Instrument Sans", system-ui, sans-serif';
    ctx.fillText(view.copy.termsTitle.toUpperCase(), padX + 18, y + 18);
    y += 50;
    ctx.font = '400 22px "Instrument Sans", system-ui, sans-serif';
    for (const line of termsLines) {
      if (line) ctx.fillText(line, padX + 18, y);
      y += 32;
    }
    y += 28;
  }

  const footerY = totalHeight - 52;
  ctx.strokeStyle = border;
  ctx.beginPath();
  ctx.moveTo(padX, footerY - 22);
  ctx.lineTo(width - padX, footerY - 22);
  ctx.stroke();

  ctx.fillStyle = muted;
  ctx.font = '400 17px "Instrument Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(
    view.copy.generatedFooter ?? 'Proposta gerada no Pincel Guia',
    padX,
    footerY + 6,
  );
  ctx.textAlign = 'right';
  ctx.fillText(
    `${view.copy.issuedAtPrefix} ${view.issuedAt}`,
    width - padX,
    footerY + 6,
  );

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/png'),
  );
  if (!blob) throw new Error('Falha ao gerar imagem PNG');
  downloadBlob(blob, 'orcamento-whatsapp.png');
}
