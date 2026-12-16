import type { ProposalFields } from '../../infrastructure/material-cost-draft-store';
import { roundCents } from '../../domain/budget/quote';
import {
  formatShortDate,
  type StudioLanguage,
} from '../../domain/i18n';

export type QuoteThemeId = 'editorial' | 'studio' | 'minimal';

export const quoteThemes: readonly { id: QuoteThemeId; label: string }[] = [
  { id: 'editorial', label: 'Editorial' },
  { id: 'studio', label: 'Estúdio' },
  { id: 'minimal', label: 'Minimal' },
];

export const quoteAccents = [
  { hex: '#ff6b4a', label: 'Vermelhão' },
  { hex: '#3b82f6', label: 'Cobalto' },
  { hex: '#10b981', label: 'Esmeralda' },
  { hex: '#64748b', label: 'Grafite' },
] as const;

export type QuoteExportCopy = {
  yourStudio: string;
  defaultSubtitle: string;
  defaultProject: string;
  notSpecified: string;
  onRequest: string;
  docEyebrow: string;
  docTitle: string;
  forClient: string;
  issuer: string;
  validity: string;
  colService: string;
  colPieces: string;
  colTotal: string;
  termsTitle: string;
  issuedAtPrefix: string;
  customOrderPrefix?: string;
  pieceSingular?: string;
  piecesPlural?: string;
  perUnitWord?: string;
  perUnitShort?: string;
  totalInvestmentLabel?: string;
  unitHeader?: string;
  approvedByPrefix?: string;
  approvalDateLabel?: string;
  generatedFooter?: string;
  pageOfPages?: string;
};

export const defaultQuoteExportCopy: QuoteExportCopy = {
  yourStudio: 'Seu ateliê',
  defaultSubtitle: 'Impressão 3D, pintura e modelagem sob encomenda',
  defaultProject: 'Serviço sob encomenda',
  notSpecified: 'Não especificado',
  onRequest: 'Sob consulta',
  docEyebrow: 'PROPOSTA',
  docTitle: 'Orçamento',
  forClient: 'Para o cliente',
  issuer: 'Emissor',
  validity: 'Validade',
  colService: 'Projeto ou serviço',
  colPieces: 'Peças',
  colTotal: 'Total',
  termsTitle: 'Condições e prazo',
  issuedAtPrefix: 'Emitido em',
  customOrderPrefix: 'Item sob encomenda',
  pieceSingular: 'peça',
  piecesPlural: 'peças',
  perUnitWord: 'por unidade',
  perUnitShort: 'un.',
  totalInvestmentLabel: 'Total do investimento',
  unitHeader: 'UNIT.',
  approvedByPrefix: 'De acordo',
  approvalDateLabel: 'Data de aprovação',
  generatedFooter: 'Proposta gerada no Pincel Guia',
  pageOfPages: 'Página {current} de {total}',
};

export function studioInitials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 'OR';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return (words[0]![0]! + words[words.length - 1]![0]!).toUpperCase();
}

export function formatQuoteIssueDate(
  isoDate?: string,
  language: StudioLanguage = 'pt',
): string {
  const parsed = isoDate ? new Date(isoDate) : new Date();
  const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  return formatShortDate(date, language);
}

export function formatUnitBreakdown(
  pieces: number,
  totalAmount: number,
  formatCurrency: (val: number) => string,
  perUnitWord = 'por unidade',
  perUnitShort = 'un.',
): { unitFormatted: string; summaryLine?: string } {
  if (!Number.isSafeInteger(pieces) || pieces <= 1) {
    return { unitFormatted: formatCurrency(totalAmount) };
  }
  const exactTotal = roundCents(totalAmount);
  const unitRounded = roundCents(exactTotal / pieces);
  const unitFormatted = formatCurrency(unitRounded);
  if (roundCents(unitRounded * pieces) === exactTotal) {
    return {
      unitFormatted,
      summaryLine: `${pieces} × ${unitFormatted} ${perUnitWord}`,
    };
  }
  return {
    unitFormatted: `~${unitFormatted}`,
    summaryLine: `~${unitFormatted} ${perUnitWord} (${pieces} ${perUnitShort} = ${formatCurrency(exactTotal)})`,
  };
}

export function resolveQuotePresentation(
  proposal: ProposalFields,
  pieces: number,
  totalAmount: number,
  formatCurrency: (val: number) => string,
  copy: QuoteExportCopy = defaultQuoteExportCopy,
  issuedAtIso?: string,
  language: StudioLanguage = 'pt',
) {
  const mergedCopy = { ...defaultQuoteExportCopy, ...copy };
  const { unitFormatted, summaryLine } = formatUnitBreakdown(
    pieces,
    totalAmount,
    formatCurrency,
    mergedCopy.perUnitWord,
    mergedCopy.perUnitShort,
  );
  return {
    seller: proposal.seller.trim() || mergedCopy.yourStudio,
    contact: proposal.contact.trim() || mergedCopy.defaultSubtitle,
    client: proposal.client.trim() || mergedCopy.notSpecified,
    project: proposal.project.trim() || mergedCopy.defaultProject,
    validity: proposal.validity
      ? formatShortDate(
          new Date(proposal.validity + 'T12:00:00'),
          language,
        )
      : mergedCopy.onRequest,
    terms: proposal.terms.trim(),
    issuedAt: formatQuoteIssueDate(issuedAtIso, language),
    totalFormatted: formatCurrency(roundCents(totalAmount)),
    unitFormatted,
    unitSummaryLine: summaryLine,
    piecesLabel: `${pieces} ${pieces === 1 ? mergedCopy.pieceSingular : mergedCopy.piecesPlural}`,
    initials: studioInitials(proposal.seller.trim() || 'OR'),
    copy: mergedCopy,
  };
}

export async function normalizeLogoFile(file: File): Promise<string> {
  if (file.size > 8 * 1024 * 1024) {
    throw new RangeError('Escolha uma logo com até 8 MB.');
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () =>
        reject(new RangeError('Não foi possível ler esta imagem.'));
      img.src = url;
    });
    const maxSide = 220;
    const width = img.naturalWidth || 220;
    const height = img.naturalHeight || 220;
    const scale = Math.min(1, maxSide / Math.max(width, height));
    const outW = Math.max(1, Math.round(width * scale));
    const outH = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(img, 0, 0, outW, outH);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}
