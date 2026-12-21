import type { ProposalFields } from '../../infrastructure/material-cost-draft-store';
import { roundCents } from '../../domain/budget/quote';
import { formatShortDate, type StudioLanguage } from '../../domain/i18n';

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
  /** Heading for the client-facing details list (scope, inclusions, terms). */
  scopeTitle?: string;
  /** Heading for the comparative package options. */
  packagesTitle?: string;
  /** Heading for the free-text conditions; falls back to termsTitle. */
  conditionsTitle?: string;
  /** Badge shown on the chosen package. */
  selectedLabel?: string;
};

/** One client-facing package option, as passed by the UI. */
export type QuotePackageOption = {
  label: string;
  total: number;
  selected?: boolean;
};

/** A package option with its total already formatted for display. */
export type QuotePackageView = {
  label: string;
  total: number;
  totalFormatted: string;
  selected: boolean;
};

/**
 * Client-facing extras for the exported proposal. `details` lines arrive
 * already localized (level, inclusions, shipping, deposit/balance, deadline,
 * revisions, photo, cancellation, license); internal cost, margin, failure
 * allowance and fees must never be passed here.
 */
export type QuotePresentationExtras = {
  details?: string[];
  packages?: QuotePackageOption[];
};

export const defaultQuoteExportCopy: QuoteExportCopy = {
  yourStudio: 'Seu ateliê',
  // Neutral on purpose: the subtitle must never promise a service (such as
  // modeling) that the chosen package may not include.
  defaultSubtitle: 'Serviço sob encomenda',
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
  scopeTitle: 'Detalhes da proposta',
  packagesTitle: 'Pacotes',
  conditionsTitle: 'Condições e prazo',
  selectedLabel: 'Selecionado',
};

export function studioInitials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  // No seller name means no invented initials; renderers draw a plain mark.
  if (!words.length) return '';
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

function mergeQuoteCopy(copy: QuoteExportCopy): Required<QuoteExportCopy> {
  const merged = { ...defaultQuoteExportCopy } as Required<QuoteExportCopy>;
  for (const [key, value] of Object.entries(copy)) {
    // Blank or missing localized strings mean "not available yet": keep the
    // neutral pt fallback instead of rendering an empty heading.
    if (typeof value === 'string' && value.trim()) {
      merged[key as keyof QuoteExportCopy] = value;
    }
  }
  if (!copy.conditionsTitle?.trim() && copy.termsTitle?.trim()) {
    merged.conditionsTitle = copy.termsTitle;
  }
  return merged;
}

export function resolveQuotePresentation(
  proposal: ProposalFields,
  pieces: number,
  totalAmount: number,
  formatCurrency: (val: number) => string,
  copy: QuoteExportCopy = defaultQuoteExportCopy,
  issuedAtIso?: string,
  language: StudioLanguage = 'pt',
  extras: QuotePresentationExtras = {},
) {
  if (!Number.isFinite(totalAmount) || totalAmount < 0) {
    throw new RangeError('O total da proposta é inválido para exportação.');
  }
  const mergedCopy = mergeQuoteCopy(copy);
  const safePieces = Number.isSafeInteger(pieces) && pieces > 0 ? pieces : 1;
  const { unitFormatted, summaryLine } = formatUnitBreakdown(
    safePieces,
    totalAmount,
    formatCurrency,
    mergedCopy.perUnitWord,
    mergedCopy.perUnitShort,
  );
  const validityDate = proposal.validity
    ? new Date(proposal.validity + 'T12:00:00')
    : undefined;
  const details = (extras.details ?? [])
    .map((line) => line.trim())
    .filter(Boolean);
  const packages: QuotePackageView[] = (extras.packages ?? []).map((option) => {
    const label = option.label.trim();
    if (!label || !Number.isFinite(option.total) || option.total < 0) {
      throw new RangeError(
        'Há um pacote inválido na proposta para exportação.',
      );
    }
    const total = roundCents(option.total);
    return {
      label,
      total,
      totalFormatted: formatCurrency(total),
      selected: option.selected === true,
    };
  });
  const seller = proposal.seller.trim();
  return {
    // Empty stays empty: the export must never invent a seller, client or
    // project. Renderers omit the line or show a neutral dash instead of a
    // placeholder that reads like real data.
    seller,
    subtitle: proposal.subtitle.trim() || mergedCopy.defaultSubtitle,
    contact: proposal.contact.trim(),
    client: proposal.client.trim(),
    project: proposal.project.trim(),
    validity:
      validityDate && !Number.isNaN(validityDate.getTime())
        ? formatShortDate(validityDate, language)
        : mergedCopy.onRequest,
    terms: proposal.terms.trim(),
    issuedAt: formatQuoteIssueDate(issuedAtIso, language),
    pieces: safePieces,
    totalFormatted: formatCurrency(roundCents(totalAmount)),
    unitFormatted,
    unitSummaryLine: summaryLine,
    piecesLabel: `${safePieces} ${safePieces === 1 ? mergedCopy.pieceSingular : mergedCopy.piecesPlural}`,
    initials: studioInitials(seller),
    details,
    packages,
    copy: mergedCopy,
  };
}

export type QuotePresentation = ReturnType<typeof resolveQuotePresentation>;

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
