export type ModuleGuide = {
  title: string;
  purpose: string;
  whenToUse: string;
  steps: readonly string[];
  note?: string;
};

export const moduleGuides = {
  laboratory: {
    title: 'Como funciona o Laboratório',
    purpose:
      'Centraliza as ferramentas práticas de pintura: Misturar tintas, Encontrar cores, Estúdio IA, Pintura 2D & 3D, Meu ateliê, Minhas tintas, Quero comprar, Orçamento e Backup completo.',
    whenToUse:
      'Quando você já vai para a bancada preparar cores, comparar receitas ou planejar luz e acabamentos.',
    steps: [
      'Escolha a ferramenta pelo objetivo do momento (misturar, buscar cor, gerar estudo visual ou simular luz).',
      'As cores e rascunhos ficam salvos localmente no navegador enquanto você alterna entre módulos.',
      'Salve suas fórmulas aprovadas em Meu ateliê e faça Backup completo quando quiser.',
    ],
  },
  mixer: {
    title: 'Como funciona Misturar tintas',
    purpose:
      'Simula o comportamento aproximado de pigmentos em gotas usando Spectral.js, permitindo equilibrar proporções, diluição e prévia sobre primer antes de gastar tinta.',
    whenToUse:
      'Para descobrir uma nova cor combinando 2 ou mais tintas, escalar gotas de uma receita ou testar cobertura sobre primer branco, cinza ou preto.',
    steps: [
      'Clique em + Adicionar tinta para escolher tintas comerciais ou usar amostras de exemplo.',
      'Ajuste as gotas de cada frasco (ou mova a régua de proporção com duas tintas) e adicione diluente se usar aerógrafo.',
      'Salve a receita aprovada no Meu ateliê ou clique em Corrigir esta mistura se precisar ajustar depois.',
    ],
    note: 'A prévia é uma estimativa digital para referência — brilho, opacidade e viscosidade reais variam por linha de tinta. Sempre teste 1 gota antes.',
  },
  colorSearch: {
    title: 'Como funciona Buscar tinta',
    purpose:
      'Compara uma cor alvo contra todo o catálogo de tintas (ou só as suas) e sugere misturas de 2 a 4 tintas, com distância e confiança da aproximação para você testar.',
    whenToUse:
      'Quando você já tem uma cor em mente (ou código HEX) e quer saber qual frasco comprar ou quais tintas misturar para chegar nela.',
    steps: [
      'Escolha a cor no seletor, cole um HEX ou use os filtros de fabricante, linha e "Somente minhas tintas".',
      'Veja as tintas comerciais mais próximas agrupadas por marca no catálogo.',
      'Clique em "Ver misturas" (e marque até 4 tintas se precisar) para gerar receitas proporcionais de aproximação e abrir direto em Misturar tintas.',
    ],
  },
  colorBrands: {
    title: 'Como funciona o Catálogo por marca',
    purpose:
      'Mostra visualmente todas as tintas de cada fabricante em quadradinhos de cor para você comparar linhas, descobrir tons e montar seu estoque.',
    whenToUse:
      'Para navegar por todas as cores de Acrilex, Vallejo, Citadel, Tamiya, AK, Scale75 e Army Painter em um só mural.',
    steps: [
      'Escolha uma marca no topo ou filtre por nome, código ou linha de tinta.',
      'Marque "Tenho" nos quadradinhos das tintas que você possui no estoque.',
      'Use os botões de ação no cartão para buscar cores próximas ou abrir direto em Misturar tintas.',
    ],
  },
  colorInventory: {
    title: 'Como funciona Minhas tintas',
    purpose:
      'Guarda localmente a lista de tintas que você já tem no estoque para que Busca e Correção sugiram apenas cores que estão ao seu alcance.',
    whenToUse:
      'Para cadastrar seus frascos (buscando por nome/código ou lendo o rótulo pela foto) e evitar receitas com tintas que você não comprou.',
    steps: [
      'Busque por marca, nome ou código — ou envie a foto do rótulo para leitura local no navegador.',
      'Marque as caixas das tintas que pertencem ao seu estoque.',
      'Ative "Somente minhas tintas" ao buscar ou corrigir cores.',
    ],
    note: 'Os dados ficam salvos apenas no navegador atual; você pode incluí-los no Backup completo pelo Meu ateliê.',
  },
  colorImage: {
    title: 'Como funciona Extrair de imagem',
    purpose:
      'Captura cores reais de uma foto ou arte de referência e lista na hora as 3 tintas comerciais mais próximas do ponto selecionado.',
    whenToUse:
      'Quando você quer copiar o esquema de cores de uma miniatura pintada, ilustração, tecido ou referência fotográfica.',
    steps: [
      'Envie sua foto e, se quiser focar em uma área pequena, use Recortar referência.',
      'Passe e clique direto sobre a área da foto ou escolha uma das cores dominantes extraídas abaixo.',
      'Clique em Misturar em qualquer tinta sugerida para levar a cor direto para Misturar tintas.',
    ],
  },
  colorCorrect: {
    title: 'Como funciona Corrigir mistura',
    purpose:
      'Sugere quais tintas e quantas gotas pingar por cima de uma mistura pronta na paleta para aproximá-la da cor desejada. É uma estimativa digital: faça uma amostra, deixe secar e compare antes de aplicar na peça.',
    whenToUse:
      'Ex.: você já tem 5 gotas de verde (ou de pele/azul) na paleta e quer levá-las até outro tom sem descartar o que já pingou.',
    steps: [
      'Em 1 · Cor atual na paleta, defina a cor que você quer alterar (ou clique em Pegar cor de foto) e quantas gotas já tem dela.',
      'Em 2 · Cor desejada, escolha a cor final que você quer alcançar.',
      'Clique em Calcular correção para ver a quantidade sugerida de cada tinta e a distância até o alvo; se quiser ajustar mais fino, clique em Abrir em Misturar tintas.',
    ],
    note: 'Mudanças entre cores muito opostas (como verde para rosa) exigem várias gotas extras para cobrir o pigmento anterior — quando isso acontecer, o app também mostra receitas limpas do zero caso prefira economizar tinta.',
  },
  aiStyles: {
    title: 'Como funciona o Estúdio IA',
    purpose:
      'Gera uma referência rápida de acabamento (Cel Shading, NMM, Grimdark, OSL, Zenital, Estúdio) em cima da foto da sua própria peça cinza ou imprimada.',
    whenToUse:
      'Para planejar onde vão luzes, sombras e contrastes antes de começar a pintar a miniatura.',
    steps: [
      'Envie a foto da miniatura e escolha um dos estilos disponíveis.',
      'Veja a prévia local imediata no navegador ou clique em Imaginar via IA para renderizar pelo Worker gratuito.',
      'Se quiser mais fidelidade de traço em peças complexas, abra Ver ou copiar prompt e cole em um modelo mais avançado como GPT/Gemini.',
    ],
    note: 'A geração gratuita via Worker é voltada para estudo rápido de luz e paleta e tem limite por hora.',
  },
  celShading: {
    title: 'Como funciona Pintura 2D & 3D',
    purpose:
      'Gera 5 tons em degraus definidos (Sombra profunda, Sombra, Base, Luz e Brilho) a partir de qualquer tinta sobre a ilustração 2D com tooltips interativos ou em modelos 3D e .STL.',
    whenToUse:
      'Para planejar pintura estilo anime/HQ, aplicar acabamentos (Cel Toon, NMM, Fosco) e estudar o ângulo da luz no modo normal ou no modo cinema.',
    steps: [
      'Escolha uma região (ou parte do modelo 3D), selecione a tinta-base e ajuste contraste e temperatura da luz.',
      'Clique nos pontos da ilustração 2D para abrir o tooltip da cor (buscar, misturar ou abrir o curso relacionado) ou pinte diretamente no 3D.',
      'Alterne para o Modo cinema se quiser ampliar o palco horizontalmente para observar cada volume.',
    ],
  },
  atelier: {
    title: 'Como funciona Meu ateliê',
    purpose:
      'Reúne todas as receitas salvas por você, com fotos da peça, primer utilizado, anotações da peça, comparação lado a lado e backup completo.',
    whenToUse:
      'Para consultar misturas antigas, comparar duas receitas antes de retocar uma peça e exportar seu histórico em JSON.',
    steps: [
      'Use a barra de busca para localizar receitas por nome da fórmula, peça ou tinta usada.',
      'Marque duas receitas para comparar gotas, cores e diluição lado a lado.',
      'Abra Backup de receitas para exportar ou restaurar todo o ateliê em outro dispositivo.',
    ],
  },
  budget: {
    title: 'Como funciona o Orçamento',
    purpose:
      'Calcula o custo unitário e por lote somando resina/filamento, tintas, consumíveis, mão de obra, frete, taxas e margem — gerando a proposta pronta para envio.',
    whenToUse:
      'Antes de passar valor e prazo para clientes de impressão 3D ou pintura personalizada de miniaturas.',
    steps: [
      'Adicione materiais e insumos gastos no projeto (você pode salvar itens recorrentes como predefinição).',
      'Informe quantas peças compõem o trabalho, horas de produção e percentuais extras de taxa/margem.',
      'Personalize tema, cor e logo do ateliê e exporte o PDF formal ou a imagem pronta para WhatsApp.',
    ],
  },
  search: {
    title: 'Como funciona a Busca geral',
    purpose:
      'Indexa cursos, aulas em vídeo, guias práticos, projetos e PDFs da Academia com tolerância a erros de digitação.',
    whenToUse:
      'Quando você sabe o nome de uma técnica (ex.: zenital, glaze, wet palette, verniz) e quer ir direto à aula ou ficha certa.',
    steps: [
      'Digite o termo desejado na busca.',
      'Use os botões de filtro para restringir entre cursos, projetos, fichas ou biblioteca.',
      'Clique em qualquer resultado para abrir direto no ponto indicado e voltar mantendo o termo buscado.',
    ],
  },
  academyHome: {
    title: 'Como funciona a Academia',
    purpose:
      'Organiza conteúdos gratuitos selecionados e creditados aos autores originais em trilhas de estudo, projetos por estilo e guias práticos.',
    whenToUse:
      'Para aprender técnicas do básico ao avançado sem precisar caçar vídeos soltos.',
    steps: [
      'Comece por Cursos se quiser uma sequência guiada com aulas, resumos e marcação de progresso.',
      'Abra Dicas práticas e Fichas e etapas de pintura para consultar materiais essenciais, preparação, fichas de tinta e PDFs gratuitos.',
      'Explore Projetos por estilo para ver referências reais e comparar abordagens de pintores diferentes.',
    ],
  },
  academyCourses: {
    title: 'Como funcionam os Cursos',
    purpose:
      'Trilhas estruturadas com vídeo sob demanda, resumo objetivo em português, exercício prático e links diretos para ferramentas e PDFs.',
    whenToUse:
      'Para estudar passo a passo em ordem lógica, registrando quais aulas você já concluiu.',
    steps: [
      'Escolha uma trilha pelo tema (Fundamentos, Materiais, Iluminação/NMM/OSL ou Cel Shading).',
      'Assista ao vídeo na etapa principal, leia o resumo e marque "Marcar como visto" ao concluir a aula.',
      'Use os atalhos integrados para testar as cores ou fichas da lição direto no Laboratório.',
    ],
  },
  academyBench: {
    title: 'Como funciona Dicas práticas e Fichas e etapas de pintura',
    purpose:
      'Reúne o guia visual "Uma peça em quatro etapas", as Fichas de pintura conectadas a Misturar tintas, regras rápidas de diluição e PDFs originais gratuitos.',
    whenToUse:
      'Como consulta rápida enquanto você está com a miniatura na mão e precisa checar etapas, consistência da tinta ou fórmulas prontas.',
    steps: [
      'Compare as quatro etapas visuais do primer às luzes finais para entender a ordem de aplicação.',
      'Clique em qualquer cor das Fichas de pintura abaixo para abrir os ingredientes direto em Misturar tintas.',
      'Acesse Dicas práticas ou Biblioteca de PDFs para checklists e referências externas creditadas.',
    ],
  },
  academyProjects: {
    title: 'Como funcionam Projetos e Treinos',
    purpose:
      'Galeria curada de pinturas completas e treinos curtos organizados por estilo (cel shading, grimdark, NMM, anime, velocidade) com créditos aos autores originais.',
    whenToUse:
      'Para buscar inspiração em um estilo específico ou encontrar estudos em português filtrando por visualizações e curtidas.',
    steps: [
      'Filtre por estilo, idioma ou palavra-chave para achar projetos parecidos com a peça que você vai pintar.',
      'Ordene por relevância, mais vistos ou curtidos e abra o vídeo original com Player sob demanda.',
      'Se quiser ampliar a pesquisa, use o atalho externo para buscar no YouTube mantendo os filtros.',
    ],
  },
  academyRoadmap: {
    title: 'Como funciona o Roadmap interativo',
    purpose:
      'Organiza o Roadmap interativo completo do zero até Cel Shading, NMM, Grimdark e Aerógrafo com vídeo, checklist prático e paletas ligadas ao Laboratório.',
    whenToUse:
      'Quando você está começando do zero ou quer acompanhar etapa por etapa o que praticar para dominar um acabamento.',
    steps: [
      'Filtre por especialização ou toque em qualquer etapa para carregar o vídeo explicativo e o passo a passo.',
      'Marque os 3 itens práticos e clique nas cores recomendadas para buscar tintas no catálogo.',
      'Conclua cada etapa para avançar sua barra de evolução e ir direto à aula ou ferramenta.',
    ],
  },
} as const satisfies Record<string, ModuleGuide>;
