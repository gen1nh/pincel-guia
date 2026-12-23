import { condorBrushGuide, iwataCleaning, wimpelManual } from './workshop';
import { ART } from '../../art-data';

export type MaterialComparison = {
  name: string;
  economical: { name: string; source?: string };
  upgrade: { name: string; source?: string };
  note?: string;
};

export type LessonLab = {
  title: string;
  subtitle: string;
  options: {
    id: string;
    label: string;
    summary: string;
    recommendation: string;
  }[];
};

type Lesson = {
  id: string;
  title: string;
  summary: string;
  drill: string;
  tool?: 'primer' | 'mixer' | 'shading';
  colors?: string[];
  video?: CuratedVideo;
  resources?: Resource[];
  materials?: MaterialComparison[];
  lab?: LessonLab;
};
type Resource = {
  title: string;
  creator: string;
  url: string;
  format: 'PDF';
  language: 'Inglês' | 'Português';
  verifiedOn: string;
};
type CuratedVideo = {
  id: string;
  creator: string;
  title: string;
  language: 'pt-BR' | 'en' | 'it';
  level: 'iniciante' | 'intermediário' | 'avançado';
  verifiedOn: string;
};
const verifiedOn = '2026-12-06';
const lexicon: Resource = {
  title: 'Painting Techniques and Results Lexicon',
  creator: 'Warhammer Community',
  url: 'https://assets.warhammer-community.com/eng_hobby-hangout-zc9pb6pzsz-4nwupcj1la.pdf',
  format: 'PDF',
  language: 'Inglês',
  verifiedOn: '2026-11-26',
};
export type Course = {
  id: string;
  title: string;
  description: string;
  level: string;
  lessons: Lesson[];
};
export const starterKitChecklist = [
  '1 pincel redondo n° 1 ou n° 2 com boa ponta',
  'Branco, preto e 2 tintas acrílicas principais',
  'Primer fosco (spray ou pincel) se a peça estiver crua',
  'Copo com água, papel absorvente e pires liso (ou paleta úmida)',
  'Suporte improvisado (tampa de garrafa + fita dupla face ou massa)',
] as const;

export const courses: Course[] = [
  {
    id: 'fundamentos',
    title: 'Fundamentos da pintura',
    description: 'Prepare a peça, aplique a cor-base e revise a pintura.',
    level: 'Iniciante',
    lessons: [
      {
        id: 'prep',
        title: 'Preparação e primer',
        summary:
          'Remova linhas de molde e suportes antes do primer. Aplique em passadas curtas (~20 cm) para criar aderência sem tampar os detalhes.',
        drill:
          'Limpe uma peça de teste, aplique duas camadas finas de primer e confira se olhos e sulcos seguem nítidos após secar.',
        tool: 'primer',
        resources: [
          {
            title: 'Warhammer Alliance Leaders’ Guide',
            creator: 'Warhammer Alliance',
            url: 'https://warhammer-alliance.com/wp-content/uploads/sites/16/2024/09/ENG_Warhammer_Alliance_Leaders_Guide_2024.pdf',
            format: 'PDF',
            language: 'Inglês',
            verifiedOn: '2026-11-26',
          },
        ],
        video: {
          id: 'OvpjKfada40',
          creator: 'Pintando Miniaturas',
          title: 'Como preparar suas miniaturas plásticas (+Primer Spray)',
          language: 'pt-BR',
          level: 'iniciante',
          verifiedOn: '2026-11-26',
        },
      },
      {
        id: 'brush-control',
        title: 'Controle do pincel',
        summary:
          'Controle umidade, espessura da tinta e descarga da ponta em papel antes de tocar a miniatura, evitando que a tinta entre na virola metálica.',
        drill:
          'Trave os dois punhos juntos na mesa e faça dez linhas paralelas finas em papel sem abrir a ponta das cerdas.',
        video: {
          id: 'Gcqhhwq6nHc',
          creator: 'Dana Howl',
          title:
            'Better Brush Control is Easy with these 3 Principles: Wetness, Thickness & Texture',
          language: 'en',
          level: 'iniciante',
          verifiedOn: '2026-11-26',
        },
      },
      {
        id: 'base',
        title: 'Camadas de base',
        summary:
          'Dilua a tinta com água aos poucos até atingir consistência de leite e construa cor uniforme em 2 a 3 demãos finas sem arrastar camada úmida.',
        drill:
          'Pinte uma área larga da peça com duas demãos bem diluídas, aguardando ~2 minutos de secagem entre cada passagem.',
        tool: 'mixer',
        video: {
          id: 'lwJtzvME6KA',
          creator: 'Pintando Miniaturas',
          title: 'Diluição de Tinta para Pincel: Do Básico ao Avançado',
          language: 'pt-BR',
          level: 'iniciante',
          verifiedOn: '2026-11-26',
        },
      },
      {
        id: 'wash',
        title: 'Sombras nos recessos',
        summary:
          'Use washes para escurecer dobras e fendas por capilaridade. Se acumular excesso em superfícies planas, sugue rapidamente com pincel limpo e seco.',
        drill:
          'Aplique wash apenas nas dobras e contornos de uma capa ou armadura e remova eventuais poças planas antes de secar.',
        video: {
          id: 'mADYQQOH9a8',
          creator: 'Brushstroke Painting Guides',
          title: 'How To Use Washes & Shades: A Step-By-Step Guide',
          language: 'en',
          level: 'iniciante',
          verifiedOn: '2026-11-26',
        },
      },
      {
        id: 'drybrush',
        title: 'Luzes com pincel seco',
        summary:
          'Retire quase toda a tinta em superfície texturizada (sem secar em papel demais) e varra de leve apenas os relevos altos sem criar aspecto empoeirado.',
        drill:
          'Realce as quinas de uma base com pedras ou cota de malha usando pincel macio levemente umedecido e tinta bem descarregada.',
        video: {
          id: 'kxuY2NXeI2M',
          creator: 'Artis Opus',
          title: 'DRYBRUSHING: A COMPLETE GUIDE',
          language: 'en',
          level: 'iniciante',
          verifiedOn: '2026-11-26',
        },
      },
      {
        id: 'first-mini',
        title: 'Pinte sua primeira miniatura',
        summary:
          'Junte base limpa, wash nos recessos e luzes pontuais nas bordas do rosto, armas e capa para concluir a peça inteira com leitura nítida.',
        drill:
          'Separe no máximo 4 cores principais na paleta e complete todas as áreas-base da sua primeira figura antes de detalhar.',
        video: {
          id: 'UQfAyfMc6xs',
          creator: 'Squidmar Miniatures',
          title: 'Painting your first ever miniature? Start here!',
          language: 'en',
          level: 'iniciante',
          verifiedOn: '2026-11-26',
        },
      },
      {
        id: 'basing',
        title: 'Acabamento da base',
        summary:
          'Finalize a base com textura e cores simples que contrastem com a miniatura, moldando o cenário com materiais nacionais acessíveis.',
        drill:
          'Cubra a base plástica com textura, pinte com um tom mais escuro ou frio que o personagem e sele a borda de preto limpo.',
        video: {
          id: 'wMtw_bykGMU',
          creator: 'Pintando Miniaturas',
          title: 'Como fazer a base da miniatura com MATERIAIS NACIONAIS',
          language: 'pt-BR',
          level: 'iniciante',
          verifiedOn: '2026-11-26',
        },
      },
      {
        id: 'finish',
        title: 'Revisão e retoques',
        summary:
          'Identifique os cinco erros mais comuns (tinta grossa, borrões em fivelas, falta de contraste, excesso de wash e brilho desigual) e limpe cada contorno.',
        drill:
          'Olhe a peça à distância de um braço sob luz neutra, limpe borrões com a cor-base e finalize com verniz fosco ou acetinado.',
        resources: [lexicon],
        video: {
          id: 'DKIPS5N5f0E',
          creator: 'Lyla Mev - The Mini Witch',
          title:
            '5 Beginner Mistakes RUINING Your Miniature Painting (and how to fix them)',
          language: 'en',
          level: 'iniciante',
          verifiedOn,
        },
      },
      {
        id: 'paleta-molhada',
        title: 'Paleta molhada (Wet Palette) na prática',
        summary:
          'Monte e regule uma paleta molhada para manter tintas acrílicas hidratadas durante toda a sessão sem encharcar o pincel.',
        drill:
          'Prepare uma paleta úmida caseira (esponja fina + papel manteiga) e teste manter uma gota de cor-base trabalhável por 45 minutos.',
        tool: 'mixer',
        video: {
          id: 'TMNq9ebhCGI',
          creator: 'Pintando Miniaturas',
          title: 'Wet Pallete: como fazer e para que serve (Paleta Molhada)',
          language: 'pt-BR',
          level: 'iniciante',
          verifiedOn: '2026-12-12',
        },
      },
      {
        id: 'diluicao-ponto',
        title: 'Ponto certo de diluição passo a passo',
        summary:
          'Entenda a consistência ideal para base, glaze e layering ajustando água ou medium sem perder cobertura nem criar marcas.',
        drill:
          'Dilua uma cor escura na paleta até deslizar suave nas costas da mão deixando transparência uniforme em duas passadas.',
        tool: 'mixer',
        video: {
          id: 'sBDVPoNXyVI',
          creator: 'Brushstroke Painting Guides',
          title: 'How To THIN YOUR PAINTS: A Step-By-Step Guide',
          language: 'en',
          level: 'iniciante',
          verifiedOn: '2026-12-12',
        },
      },
    ],
  },
  {
    id: 'cel',
    title: 'Cel shading anime 2D',
    description: 'Construa luzes chapadas e defina os contornos.',
    level: 'Depois dos fundamentos',
    lessons: [
      {
        id: 'values',
        title: 'Luz e sombra chapadas',
        summary:
          'Defina uma única fonte de luz direcional e separe claramente sombra, tom médio e luz sem tentar suavizar as bordas entre os planos.',
        drill:
          'Teste a regra de três tons no simulador de Cel shading e pinte primeiro os blocos maiores da peça.',
        colors: ['#8c3816', '#d46b26', '#f3a45e'],
        tool: 'shading',
        video: {
          id: 'CgOZihDQZeU',
          creator: 'Pintando Miniaturas',
          title:
            'Guia básico de LUZ e SOMBRA para pintura de miniaturas - Iniciantes e principiantes',
          language: 'pt-BR',
          level: 'iniciante',
          verifiedOn: '2026-11-26',
        },
      },
      {
        id: 'shadow-map',
        title: 'Mapa de sombras em quadrinhos',
        summary:
          'Mapeie onde as sombras projetadas caem antes de detalhar: use luz branca ou preta fotográfica sobre o primer para marcar o mapa exato dos recortes.',
        drill:
          'Fotografe sua peça no primer sob uma única luminária de cima para gravar exatamente onde encerrar cada sombra dura.',
        video: {
          id: 'E9olBV0kP3g',
          creator: 'Green Stuff World',
          title: 'Cel-Shading Miniatures: Achieve a comic look!',
          language: 'en',
          level: 'intermediário',
          verifiedOn: '2026-11-26',
        },
      },
      {
        id: 'lines',
        title: 'Contornos e line art',
        summary:
          'Trace linhas escuras finas apenas onde duas superfícies mudam de plano ou cor (dobra de roupa, queixo, músculos) evitando excesso que polua o rosto.',
        drill:
          'Use tinta preta diluída com boa fluidez (ou nanquim acrílico) e pinte os contornos apoiando os punhos na bancada.',
        video: {
          id: 'D0RQLzNgKrc',
          creator: 'Pintando Miniaturas',
          title: 'Como pintar estilo Anime (Cell Shading)',
          language: 'pt-BR',
          level: 'intermediário',
          verifiedOn: '2026-11-26',
        },
      },
      {
        id: 'color-blocking',
        title: 'Blocos de cor no estilo Borderlands',
        summary:
          'Combine cores saturadas em blocos limpos com hachuras curtas e traços gráficos para dar estética de HQ/cel shading que funciona de qualquer ângulo.',
        drill:
          'Adicione de 2 a 4 hachuras paralelas nos cantos sombreados de um escudo ou ombreira para reforçar o visual de quadrinho.',
        video: {
          id: 'G3rfgSaheGA',
          creator: 'Epic Duck Studios',
          title: 'Comic Style Miniature Painting - Borderlands Style Minis',
          language: 'en',
          level: 'intermediário',
          verifiedOn: '2026-11-26',
        },
      },
      {
        id: 'edge-lights',
        title: 'Luzes de recorte',
        summary:
          'Substitua luzes metálicas ou foscas suaves por faixas claras finas e contornos brilhantes nas arestas mais expostas à luz principal.',
        drill:
          'Desenhe filetes claros bem estreitos no topo dos cabelos, gola e dobras voltadas para a luminária.',
        video: {
          id: 'Ixhes5ujQNI',
          creator: "Kiki's Miniatures Mania",
          title:
            'Dipingere miniature in stile CEL-SHADING - Cel-Shaded Miniatures',
          language: 'it',
          level: 'intermediário',
          verifiedOn: '2026-11-26',
        },
      },
      {
        id: 'toon-study',
        title: 'Estudo rápido de valores',
        summary:
          'Aprenda em 5 minutos como a leitura de valores (claro × escuro) carrega 90% do efeito anime mesmo antes das linhas pretas entrarem na peça.',
        drill:
          'Converta uma foto da sua pintura para preto e branco no celular para conferir se luz e sombra separam claramente sem depender da linha.',
        video: {
          id: 'RaZej_Ra5AY',
          creator: 'MiniQuest 64',
          title: 'CEL SHADING explained In 5 Minutes!',
          language: 'en',
          level: 'intermediário',
          verifiedOn: '2026-11-26',
        },
      },
      {
        id: 'anime-project',
        title: 'Projeto: miniatura com acabamento 2D',
        summary:
          'Acompanhe um projeto completo do primer ao verniz 100% fosco — etapa essencial para matar reflexos reais da luz que quebram a ilusão 2D.',
        drill:
          'Feche o estudo completo com duas passadas finas de verniz acrílico fosco para travar todos os tons sob controle.',
        video: {
          id: 'oavnRpQ1ods',
          creator: 'Musha Miniatures',
          title:
            'Creating the Perfect Cell Shaded Miniature: A Step by Step Guide - Painting Kroot Hounds',
          language: 'it',
          level: 'intermediário',
          verifiedOn: '2026-11-26',
        },
      },
    ],
  },
  {
    id: 'realismo',
    title: 'Realismo',
    description: 'Pratique transições suaves para dar volume.',
    level: 'Intermediário',
    lessons: [
      {
        id: 'layers',
        title: 'Transições e volume',
        summary:
          'Entenda como construir profundidade progressiva entre sombra e brilho respeitando a direção da luz e selando cada acabamento.',
        drill:
          'Pinte uma transição em três tons (sombra, médio e luz) num tecido ou capa antes de iniciar misturas finas.',
        resources: [lexicon],
        video: {
          id: 'rVDOMVnJdd0',
          creator: 'Tenda Arcana RPG',
          title: 'Como pintar miniaturas de RPG - Luz, sombra e verniz',
          language: 'pt-BR',
          level: 'intermediário',
          verifiedOn,
        },
      },
      {
        id: 'wet-blending',
        title: 'Mistura úmida na peça',
        summary:
          'Coloque duas tintas ainda molhadas lado a lado na miniatura e mescle a fronteira direto com o pincel limpo úmido para degradês rápidos em minutos.',
        drill:
          'Escolha uma lâmina ou manto liso e aplique sombra e luz frescas juntas, trabalhando apenas a faixa central de encontro.',
        video: {
          id: 'uqFnsbE1Mr4',
          creator: 'Zumikito Miniatures',
          title: 'FASTEST Way to Blend! | Wet Blending explained in 5 minutes',
          language: 'en',
          level: 'intermediário',
          verifiedOn: '2026-11-26',
        },
      },
      {
        id: 'glaze',
        title: 'Veladuras e transições suaves',
        summary:
          'Dilua a tinta quase transparente (glaze), retire o excesso em papel toalha e faça passadas finas do ponto claro em direção ao pigmento que deseja intensificar.',
        drill:
          'Suavize os degraus de uma transição feita em camadas aplicando 4 passadas bem secas de glaze do tom intermediário.',
        video: {
          id: 'rEcDL8mLZzo',
          creator: 'Vince Venturella',
          title: 'Ultimate Guide to Glazing - HC 391',
          language: 'en',
          level: 'intermediário',
          verifiedOn: '2026-11-26',
        },
      },
      {
        id: 'skin-study',
        title: 'Preparação de uma paleta de pele',
        summary:
          'Observe como tons frios/avermelhados nas sombras enriquecem a pele realista tanto no pincel quanto no aerógrafo, evitando aquele aspecto pálido plástico.',
        drill:
          'Misture sombra quente/avermelhada com tom de pele médio e branco quente na paleta e teste os degraus num busto ou braço.',
        video: {
          id: 'y5zHgw95KyE',
          creator: 'William Lins Colecionáveis',
          title:
            'Tutorial Completo | Pintura de Pele Realista em Impressão 3D | Pincel e Aerógrafo Passo a Passo',
          language: 'pt-BR',
          level: 'intermediário',
          verifiedOn: '2026-11-26',
        },
      },
      {
        id: 'skin',
        title: 'Pele e expressão',
        summary:
          'Mapeie luzes em testa, maçãs do rosto, ponta do nariz e queixo, reservando um toque sutil de cor fria ou rosada ao redor de olhos, bochechas e barba.',
        drill:
          'Ilumine o topo das bochechas e do nariz em pequenos toques pontilhados (stippling) antes de unir tudo com glaze fino de pele.',
        video: {
          id: 'WNUpeuEM0h4',
          creator: 'Kit Chronicles',
          title: 'How to Paint Realistic Miniature Faces - Step by Step',
          language: 'en',
          level: 'intermediário',
          verifiedOn: '2026-11-26',
        },
      },
      {
        id: 'leather',
        title: 'Textura de couro',
        summary:
          'Construa couro crível sem pintura lisa: faça micro-arranhões finos e pontinhos claros nas dobras gastas antes de aplicar uma veladura marrom por cima.',
        drill:
          'Pinte uma bolsa ou bota com marrom escuro e desenhe dezenas de risquinhos ocre nas quinas dobradas.',
        video: {
          id: 'x7SNEi1cOYQ',
          creator: 'Kujo Painting',
          title: 'Paint Leather - Fast and Easy',
          language: 'en',
          level: 'intermediário',
          verifiedOn: '2026-11-26',
        },
      },
      {
        id: 'realism-project',
        title: 'Projeto: volume e acabamento',
        summary:
          'Use filtros transparentes de cor (color glazing) sobre bases iluminadas em alto contraste para criar sombras vibrantes e tecidos com profundidade real.',
        drill:
          'Aplique sombras azuladas/violetas sob um tecido quente vermelho ou verde usando glaze bem controlado.',
        video: {
          id: 'A13JfFJxtIg',
          creator: 'Dana Howl',
          title: 'How to Glaze Miniatures: A Beginner’s Guide to Color Glazing',
          language: 'en',
          level: 'intermediário',
          verifiedOn: '2026-11-26',
        },
        resources: [lexicon],
      },
      {
        id: 'wet-palette-control',
        title: 'Controle de umidade na paleta para veladuras',
        summary:
          'Regule a quantidade de água sob o papel da paleta molhada para trabalhar misturas suaves, wet blending e glazes longos sem separar o pigmento.',
        drill:
          'Faça uma transição de 3 tons na paleta úmida descarregando o pincel antes de tocar a superfície curva da miniatura.',
        tool: 'mixer',
        video: {
          id: 'NLcuicvJFKo',
          creator: 'Brushstroke Painting Guides',
          title: 'How To Make & Use A Wet Palette: A Step-By-Step Guide',
          language: 'en',
          level: 'intermediário',
          verifiedOn: '2026-12-12',
        },
      },
    ],
  },
  {
    id: 'efeitos',
    title: 'Iluminação, NMM e efeitos',
    description:
      'Domine luz zenital, pintura rápida (Slapchop), NMM e brilho OSL.',
    level: 'Avançado',
    lessons: [
      {
        id: 'zenithal',
        title: 'Luz zenital (Zenithal Highlight)',
        summary:
          'Entenda por que aplicar primer preto seguido de spray ou aerógrafo branco de cima para baixo revela todo o mapa natural de sombras antes da cor.',
        drill:
          'Faça um priming zenital em peça preta borrifando cinza a 45° e branco puro somente de cima a 90°.',
        video: {
          id: '6PgGh6MxPSg',
          creator: 'FORJA PINTADA',
          title: 'DICA DA FORJA - POR QUE USAR O ZENITAL',
          language: 'pt-BR',
          level: 'intermediário',
          verifiedOn,
        },
      },
      {
        id: 'slapchop',
        title: 'Pintura rápida (Slapchop e Contrast)',
        summary:
          'Combine pré-sombreamento escuro, drybrush pesado em cinza/branco e tintas translúcidas (Contrast / Speedpaint / glazes) para pintar rápido sem perder volume.',
        drill:
          'Prepare uma miniatura com fundo preto + drybrush cinza e branco e aplique uma camada uniforme de tinta translúcida.',
        video: {
          id: 'BgipUZi2VdI',
          creator: 'Pintando Miniaturas',
          title: 'SLAPCHOP Explicado: Por Que É a Técnica Mais Rápida',
          language: 'pt-BR',
          level: 'iniciante',
          verifiedOn,
        },
      },
      {
        id: 'tmm',
        title: 'Metais verdadeiros com profundidade',
        summary:
          'Eleve tintas metálicas comuns (True Metallic Metal) combinando sombreados escuros foscos, controle de reflexo e arestas bem marcadas como no NMM.',
        drill:
          'Sombreie uma espada ou placa metálica com wash/tinta fosca escura nas fendas e puxe o brilho final com prata clara só no gume.',
        video: {
          id: 'GdPeJ367b6g',
          creator: 'Vince Venturella',
          title: 'How to Paint Better Looking Steel - Hobby Cheating 293',
          language: 'en',
          level: 'intermediário',
          verifiedOn,
        },
      },
      {
        id: 'nmm-steel',
        title: 'Metal Não Metálico (NMM) — Aço',
        summary:
          'Simule reflexos espelhados de aço usando apenas tintas foscas (preto/azul-aço/cinza/branco): o segredo é o contraste máximo perto das áreas claras.',
        drill:
          'Observe uma lâmina cilindrada ou plana, marque onde bate o reflexo secundário (bounce light) e deixe faixas bem escuras ao lado dos brancos puros.',
        colors: ['#2b313a', '#7c8b9e', '#eef3f8'],
        tool: 'mixer',
        video: {
          id: 'fCKkKrWafZM',
          creator: 'Vince Venturella',
          title: 'Ultimate Guide to Non Metallic Metal - HC 493',
          language: 'en',
          level: 'avançado',
          verifiedOn,
        },
      },
      {
        id: 'nmm-gold',
        title: 'Metal Não Metálico (NMM) — Ouro',
        summary:
          'Construa o efeito dourado fosco transitando de marrom escuro e ocre quente para amarelo claro e pontos pontuais de branco puro nos cantos mais brilhantes.',
        drill:
          'Pinte uma fivela ou ombreira partindo de marrom chocolate escuro até chegar a pontinhos brancos nas quinas superiores.',
        colors: ['#6b4214', '#d49b38', '#f9e39b'],
        video: {
          id: 'f9InRPE2gFk',
          creator: 'Pintando Miniaturas',
          title:
            'Tutorial Básico: Efeito de Metal Dourado (Metal não metálico ou NMM)',
          language: 'pt-BR',
          level: 'intermediário',
          verifiedOn,
        },
      },
      {
        id: 'osl',
        title: 'Iluminação de fonte (OSL)',
        summary:
          'Crie efeito de luz brilhante saindo de lanternas, espadas mágicas ou olhos: a fonte sempre precisa ser o ponto mais claro da peça ao redor de sombras fortes.',
        drill:
          'Deixe o ambiente próximo da luz mais escuro, faça um núcleo quase branco na fonte e aplique halo colorido diminuindo a saturação ao afastar.',
        colors: ['#0f4f5c', '#23b5c4', '#b8f7ff'],
        tool: 'shading',
        video: {
          id: 'OxVBsBpFOjw',
          creator: 'Pintando Miniaturas',
          title: 'Como pintar efeitos de luz - OSL',
          language: 'pt-BR',
          level: 'avançado',
          verifiedOn,
        },
      },
    ],
  },
  {
    id: 'materiais',
    title: 'Materiais e kit inicial',
    description:
      'Escolha o que realmente precisa comprar em cada etapa e compare opções econômicas e upgrades.',
    level: 'Guia de bancada',
    lessons: [
      {
        id: 'preparo',
        title: 'Preparo, lixas e primer',
        summary:
          'Identifique o material da miniatura, remova marcas sem apagar detalhes e aplique primer fino para ancorar a pintura.',
        drill:
          'Lixe marcas de suporte úmidas (#600–#1000) ou raspe linhas de molde a 90° antes de testar duas passadas leves de primer.',
        tool: 'primer',
        lab: {
          title: 'Guia rápido por material da peça',
          subtitle:
            'Escolha do que sua miniatura é feita para saber como preparar:',
          options: [
            {
              id: 'resina',
              label: 'Resina 3D',
              summary:
                'Lave com álcool isopropílico e garanta pós-cura seca antes de lixar.',
              recommendation:
                'Lixe marcas de suporte sempre com água (#600–#1000). Use primer acrílico (pincel ou aerógrafo) em 2 passadas leves.',
            },
            {
              id: 'pvc',
              label: 'PVC / Boardgame',
              summary:
                'Material flexível que costuma vir com desmoldante de fábrica.',
              recommendation:
                'Lave com detergente neutro e escova macia antes do primer. Prefira primer acrílico à base d’água para evitar reação pegajosa.',
            },
            {
              id: 'ps',
              label: 'Plástico rígido (Kit)',
              summary: 'Superfície lisa e estável, fácil de raspar e colar.',
              recommendation:
                'Raspe linhas de molde com lâmina a 90°, passe esponja abrasiva fina (#1000) nas áreas lisas e aplique qualquer primer para modelismo.',
            },
          ],
        },
        materials: [
          {
            name: 'Peça para praticar',
            economical: { name: 'Miniatura plástica simples ou peça de teste' },
            upgrade: { name: 'Miniatura já preparada para pintura' },
            note: 'Prefira uma peça com áreas grandes. Uma peça já preparada permite seguir direto para o pincel.',
          },
          {
            name: 'Lixa fina, se houver marcas',
            economical: {
              name: 'Norton Lixa d’Água T223',
              source:
                'https://www.nortonabrasives.com/pt-br/folha-de-lixa-dagua-t223',
            },
            upgrade: {
              name: 'Tamiya Sanding Sponge Sheet 1000',
              source:
                'https://www.tamiya.com/english/products/87149/index.html',
            },
            note: 'Em resina, siga a pós-cura e o controle de pó indicados pelo fabricante.',
          },
          {
            name: 'Primer, se a peça estiver crua',
            economical: {
              name: 'Acrilex Primer para Metais, PET e Vidro',
              source:
                'https://acrilex.com.br/produto/primer-para-metais-pet-e-vidro/',
            },
            upgrade: {
              name: 'Vallejo Surface Primer Grey',
              source:
                'https://acrylicosvallejo.com/wp-content/uploads/2025/10/Catalogo_2026-R02.pdf',
            },
            note: 'Teste sempre num retalho ou tampa antes de aplicar na peça final.',
          },
        ],
        video: {
          id: 'OvpjKfada40',
          creator: 'Pintando Miniaturas',
          title: 'Como preparar suas miniaturas plásticas (+Primer Spray)',
          language: 'pt-BR',
          level: 'iniciante',
          verifiedOn: '2026-11-26',
        },
      },
      {
        id: 'primeira-pintura',
        title: 'Pincéis, tintas acrílicas e paleta',
        summary:
          'Monte seu kit inicial enxuto: 1 pincel redondo com ponta íntegra, cores-base essenciais e controle de diluição sem desperdiçar dinheiro em kits gigantes.',
        drill:
          'Separe branco, preto e duas cores principais no pires ou paleta úmida e pinte duas demãos finas sem empastar o relevo.',
        tool: 'mixer',
        lab: {
          title: 'Qual diluição usar agora?',
          subtitle:
            'Selecione o tipo de camada para ver o ponto certo na paleta:',
          options: [
            {
              id: 'base',
              label: 'Cor-base (1ª camada)',
              summary: 'Cobertura uniforme mantendo sulcos limpos.',
              recommendation:
                'Consistência de leite integral (~3:1 tinta:água). A primeira demão pode ficar levemente translúcida — cubra na 2ª.',
            },
            {
              id: 'layer',
              label: 'Camadas / Luzes',
              summary: 'Transições suaves sem degraus visíveis.',
              recommendation:
                'Um pouco mais fina (~2:1 ou 1:1). Descarregue bem no papel para não empoçar fora da área iluminada.',
            },
            {
              id: 'glaze',
              label: 'Glaze (Filtro de cor)',
              summary: 'Tinge levemente a camada de baixo sem apagá-la.',
              recommendation:
                'Bem diluída (~1:3 ou mais), quase translúcida na unha. Retire o excesso no papel antes de encostar na peça.',
            },
          ],
        },
        materials: [
          {
            name: 'Pincel redondo com boa ponta',
            economical: {
              name: 'Condor Pincel Artístico Redondo 4415',
              source:
                'https://www.condor.ind.br/produto/pintura-artistica/pincel-artistico-redondo-4415',
            },
            upgrade: {
              name: 'The Army Painter Hobby Starter Brush Set',
              source:
                'https://thearmypainter.com/products/brushes-hobby-starter-brush-set-tl5067p',
            },
            note: 'Um único redondo n° 1 ou n° 2 já resolve 80% da primeira pintura.',
          },
          {
            name: 'Tintas acrílicas',
            economical: {
              name: 'Corfix Decorfix Fosca',
              source:
                'https://www.corfix.com.br/wp-content/uploads/2016/11/Tintas-Acrilicas-Decorativas-CORFIX.pdf',
            },
            upgrade: {
              name: 'The Army Painter Warpaints Fanatic Starter Set',
              source:
                'https://thearmypainter.com/products/warpaints-fanatic-warpaints-fanatic-starter-set-wp8066p',
            },
            note: 'Comece com branco, preto, a cor principal da peça e uma de destaque.',
          },
          {
            name: 'Paleta e limpeza',
            economical: {
              name: 'Pires branco, copo de água e papel absorvente',
            },
            upgrade: {
              name: 'The Army Painter Wet Palette',
              source:
                'https://thearmypainter.com/products/tools-wet-palette-tl5051p',
            },
          },
          {
            name: 'Iluminação da bancada',
            economical: { name: 'Luminária comum ou luz de janela' },
            upgrade: { name: 'Luminária de mesa ajustável com luz neutra' },
          },
        ],
        video: {
          id: 'lwJtzvME6KA',
          creator: 'Pintando Miniaturas',
          title: 'Diluição de Tinta para Pincel: Do Básico ao Avançado',
          language: 'pt-BR',
          level: 'iniciante',
          verifiedOn: '2026-11-26',
        },
      },
      {
        id: 'acabamento',
        title: 'Luz, sombra e verniz final',
        summary:
          'Escolha ponta para detalhes, paleta úmida e o verniz certo (fosco ou acetinado) conforme o estilo do seu projeto.',
        drill:
          'Teste misturar 3 tons de uma mesma cor na paleta e sele metade de uma peça com verniz fosco para comparar reflexo e leitura.',
        tool: 'shading',
        lab: {
          title: 'Escolha de estilo e verniz final',
          subtitle:
            'Veja como adaptar contraste e proteção ao estilo do projeto:',
          options: [
            {
              id: 'cel',
              label: 'Anime / Cel shading',
              summary:
                'Planos chapados bem recortados e linhas nítidas de contorno.',
              recommendation:
                'Use 3 a 4 valores sem degradê no meio e feche com verniz 100% fosco para eliminar brilhos reais indesejados.',
            },
            {
              id: 'realismo',
              label: 'Realismo / Exposição',
              summary:
                'Degradê controlado com texturas diferenciadas (tecido × metal).',
              recommendation:
                'Misture glazes nas transições e use verniz fosco em pele/tecido e acetinado apenas em couro ou metal.',
            },
            {
              id: 'wargame',
              label: 'Mesa / Boardgame',
              summary:
                'Leitura forte em grupos de peças resistentes ao manuseio.',
              recommendation:
                'Capriche nas luzes de borda (edge highlight) e aplique 2 demãos finas de verniz fosco acrílico para proteger do toque.',
            },
          ],
        },
        materials: [
          {
            name: 'Ponta fina para detalhes',
            economical: {
              name: 'O seu pincel redondo, mantendo a ponta limpa e alinhada',
            },
            upgrade: {
              name: 'Winsor & Newton Series 7 Miniature',
              source:
                'https://www.winsornewton.com/products/series-7-kolinsky-sable-brush-series-7-kolinsky-sable-mintature-painting-brush-round',
            },
          },
          {
            name: 'Paleta para misturar tons',
            economical: {
              name: 'Pires branco e as tintas da primeira pintura',
            },
            upgrade: {
              name: 'Redgrass Everlasting Wet Palette',
              source: 'https://www.redgrasscreative.com/category/wet-palette/',
            },
          },
        ],
        video: {
          id: 'CgOZihDQZeU',
          creator: 'Pintando Miniaturas',
          title:
            'Guia básico de LUZ e SOMBRA para pintura de miniaturas - Iniciantes e principiantes',
          language: 'pt-BR',
          level: 'iniciante',
          verifiedOn,
        },
      },
      {
        id: 'aerografo',
        title: 'Aerógrafo, compressor e limpeza',
        summary:
          'Compare equipamentos de entrada e profissionais, entenda pressão (PSI), diluição no copo e higiene segura na bancada.',
        drill:
          'Pratique os 4 tempos do gatilho (ar, tinta, solta tinta, solta ar) em papel cartão ajustando diluição antes de apontar para a miniatura.',
        resources: [wimpelManual, iwataCleaning],
        lab: {
          title: 'Diagnóstico rápido de jato',
          subtitle:
            'Aconteceu algo estranho no papel de teste? Veja o ajuste imediato:',
          options: [
            {
              id: 'respingo',
              label: 'Pontos / aspecto áspero',
              summary: 'A tinta está secando no ar ou grossa demais.',
              recommendation:
                'Aproxime um pouco o aerógrafo (~10–12 cm), aumente levemente o diluente ou suba +2 PSI.',
            },
            {
              id: 'aranha',
              label: 'Escorrendo / "aranha"',
              summary:
                'Excesso de ar ou tinta fina demais acumulada num ponto.',
              recommendation:
                'Baixe a pressão para 14–18 PSI, afaste a mão ou puxe menos o gatilho mantendo movimento contínuo.',
            },
            {
              id: 'entupido',
              label: 'Entupindo na ponta (tip dry)',
              summary: 'Pigmento secando na ponta exposta da agulha.',
              recommendation:
                'Limpe a ponta com cotonete úmido de limpador e adicione 1 gota de flow improver na mistura.',
            },
          ],
        },
        materials: [
          {
            name: 'Aerógrafo de dupla ação',
            economical: {
              name: 'Wimpel MP-1003',
              source: wimpelManual.url,
            },
            upgrade: {
              name: 'Iwata Eclipse HP-CS',
              source: 'https://www.iwata-airbrush.com/airbrushes.html',
            },
          },
          {
            name: 'Compressor e mangueira',
            economical: {
              name: 'Compressor de bancada com regulador e filtro de umidade',
            },
            upgrade: {
              name: 'Iwata Smart Jet Pro',
              source: 'https://www.iwata-airbrush.com/iwata-smart-jet-pro.html',
            },
          },
          {
            name: 'Tinta, diluente e limpador',
            economical: {
              name: 'Tinta própria para aerógrafo com diluente e limpador da mesma marca',
            },
            upgrade: {
              name: 'Vallejo Model Air e Airbrush Thinner 71.161',
              source:
                'https://acrylicosvallejo.com/wp-content/uploads/2025/10/Catalogo_2026-R02.pdf',
            },
          },
        ],
        video: {
          id: 'JQiF1a0MG4U',
          creator: 'Pintando Miniaturas',
          title: 'Primeiros passos com aerógrafo',
          language: 'pt-BR',
          level: 'intermediário',
          verifiedOn,
        },
      },
    ],
  },
];

export const academyLibrary: Resource[] = [
  ...new Map(
    [
      condorBrushGuide,
      wimpelManual,
      ...courses.flatMap((course) =>
        course.lessons.flatMap((lesson) => lesson.resources ?? []),
      ),
      iwataCleaning,
    ].map((resource) => [resource.url, resource]),
  ).values(),
];

// Capas do Figma fechado (folhas de assets recortadas em
// public/artwork/academia). Curso sem capa própria cai na trilha antiga.
const academyCourseCovers: Record<string, string> = {
  fundamentos: ART['/artwork/academia/escudo-leao.webp']!,
  cel: ART['/artwork/academia/cavaleiros.webp']!,
  realismo: ART['/artwork/academia/anao.webp']!,
  efeitos: ART['/artwork/academia/cavaleiro-dourado.webp']!,
  materiais: ART['/artwork/academia/pinceis-tintas.webp']!,
};

export function academyCourseCover(id: string) {
  return academyCourseCovers[id] ?? `/artwork/academia/trilhas/${id}.webp`;
}
