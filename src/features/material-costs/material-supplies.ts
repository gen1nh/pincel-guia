import type { BudgetBasis, MaterialRole } from '../../domain/budget/model';
import type { MaterialEntry } from '../../infrastructure/material-cost-draft-store';

export type MaterialChoice = Pick<
  MaterialEntry,
  'name' | 'unit' | 'packageSize'
> & {
  role?: MaterialRole;
  basis?: BudgetBasis;
  usedUnit?: MaterialEntry['unit'];
  levelRank?: number;
};

const primer = 'https://acrilex.com.br/produto/primer-para-metais-pet-e-vidro/';
const airbrush = 'https://thearmypainter.com/collections/warpaints-air';
const matteVarnish = 'https://acrilex.com.br/produto/verniz-acrilico-fosco/';
export const supplies = [
  {
    name: 'Resina Anycubic Standard Resin V2',
    unit: 'mL',
    role: 'printing',
    basis: 'job',
    levelRank: 10,
    packageSize: '1000',
    source: 'https://store.anycubic.com/products/standard-resin-v2',
  },
  {
    name: 'Filamento Polymaker Panchroma Matte PLA (PolyTerra)',
    unit: 'g',
    role: 'printing',
    basis: 'job',
    levelRank: 10,
    packageSize: '1000',
    source: 'https://eu-wholesale.polymaker.com/products/panchroma-matte',
  },
  {
    name: 'Primer Acrilex para Metais, PET e Vidro',
    role: 'painting',
    basis: 'job',
    levelRank: 40,
    unit: 'mL',
    packageSize: '100',
    source: primer,
  },
  {
    name: 'Primer Acrilex para Metais, PET e Vidro',
    role: 'painting',
    basis: 'job',
    levelRank: 40,
    unit: 'mL',
    packageSize: '250',
    source: primer,
  },
  {
    name: 'Diluente The Army Painter Airbrush Medium',
    role: 'painting',
    basis: 'job',
    levelRank: 50,
    unit: 'mL',
    packageSize: '100',
    source: airbrush,
  },
  {
    name: 'Verniz brilhante The Army Painter Warpaints Air',
    role: 'painting',
    basis: 'job',
    levelRank: 50,
    unit: 'mL',
    packageSize: '100',
    source: airbrush,
  },
  {
    name: 'Resina Elegoo ABS-Like V3.0',
    unit: 'mL',
    role: 'printing',
    basis: 'job',
    levelRank: 10,
    packageSize: '1000',
    source: 'https://us.elegoo.com/products/elegoo-abs-like-resin-v-3-0',
  },
  {
    name: 'Verniz acrílico fosco Acrilex · 16910',
    role: 'painting',
    basis: 'job',
    levelRank: 50,
    unit: 'mL',
    packageSize: '100',
    source: matteVarnish,
  },
  {
    name: 'Verniz acrílico fosco Acrilex · 16925',
    role: 'painting',
    basis: 'job',
    levelRank: 50,
    unit: 'mL',
    packageSize: '250',
    source: matteVarnish,
  },
  {
    name: 'Álcool Isopropílico 99,8% (limpeza de resina)',
    role: 'consumable',
    basis: 'job',
    unit: 'mL',
    packageSize: '1000',
    source: 'https://www.anycubic.com/blogs/news/how-to-clean-resin-3d-prints',
  },
  {
    name: 'Filme FEP / nFEP reposição tanque resina',
    role: 'consumable',
    basis: 'job',
    unit: 'un.',
    packageSize: '1',
    source:
      'https://store.anycubic.com/collections/accessories-for-resin-3d-printer',
  },
  {
    name: 'Resina 8K / Water-Washable Alta Precisão',
    unit: 'mL',
    role: 'printing',
    basis: 'job',
    levelRank: 10,
    packageSize: '1000',
    source: 'https://us.elegoo.com/products/elegoo-water-washable-resin-8k',
  },
  {
    name: 'Diluente Acrílico / Flow Improver Vallejo 71.161',
    role: 'painting',
    basis: 'job',
    levelRank: 50,
    unit: 'mL',
    packageSize: '200',
    source:
      'https://acrylicosvallejo.com/en/product/hobby/auxiliaries-model/airbrush-thinner-71161/',
  },
  {
    name: 'Pincel sintético ponta fina (nº 0 ou nº 1)',
    role: 'consumable',
    basis: 'job',
    unit: 'un.',
    packageSize: '1',
    source: 'https://tigrepinceis.com.br/',
  },
  {
    name: 'Lixa d’água / Esponja abrasiva fina (grão 400–1200)',
    role: 'consumable',
    basis: 'job',
    unit: 'un.',
    packageSize: '1',
    source: 'https://www.3m.com.br/',
  },
  {
    name: 'Cola instantânea cianoacrilato gel',
    role: 'other',
    basis: 'job',
    unit: 'g',
    packageSize: '20',
    source: 'https://www.tekbond.com.br/',
  },
  {
    name: 'Massa Epóxi Putty (preenchimento de emendas)',
    role: 'other',
    basis: 'job',
    unit: 'g',
    packageSize: '100',
    source: 'https://www.tekbond.com.br/',
  },
  {
    name: 'Luvas nitrílicas descartáveis (uso em resina/pintura)',
    role: 'consumable',
    basis: 'job',
    unit: 'un.',
    packageSize: '100',
    source: 'https://www.anycubic.com/blogs/news/how-to-clean-resin-3d-prints',
  },
  {
    name: 'Base redonda 32 mm para miniatura',
    role: 'other',
    basis: 'job',
    unit: 'un.',
    packageSize: '1',
    source: 'https://www.printables.com/',
  },
  {
    name: 'Caixa + plástico bolha para envio seguro',
    role: 'packaging',
    basis: 'job',
    unit: 'un.',
    packageSize: '1',
    source: 'https://www.correios.com.br/',
  },
] satisfies Array<MaterialChoice & { source: string }>;
