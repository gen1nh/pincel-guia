import { courses } from './courses';
import { projectGroups } from './projects';
import { benchGuides } from './workshop';

function academyPage(heading: string, description: string) {
  return { heading, description, title: heading + ' | Pincel Guia' };
}

const academyPages = {
  '/academia/bancada': academyPage('Fichas e etapas de pintura', 'Compare as etapas da pintura e abra as receitas no misturador.'),
  '/academia/trilha': academyPage(
    'Roadmap de especialização',
    'Árvore interativa do zero às técnicas avançadas de pintura de miniaturas.',
  ),
  '/academia/cursos': academyPage(
    'Cursos de pintura de miniaturas',
    'Siga aulas de pintura em ordem.',
  ),
  '/academia/dicas': academyPage(
    'Dicas práticas',
    'Consulte técnicas de bancada e referências.',
  ),
  '/academia/biblioteca': academyPage(
    'Biblioteca de PDFs',
    'Acesse manuais e guias em suas fontes originais.',
  ),
  '/academia/treinos': academyPage(
    'Treinos de pintura',
    'Pratique técnicas em projetos guiados.',
  ),
  '/academia/primeira-miniatura': academyPage(
    'Pinte sua primeira miniatura',
    'Comece pelas aulas de fundamentos.',
  ),
};

export const academyPublicPages: Record<
  string,
  ReturnType<typeof academyPage>
> = {
  ...academyPages,
  ...Object.fromEntries(
    courses.flatMap((course) => {
      const path = '/academia/cursos/' + course.id;
      return [
        [path, academyPage(course.title, course.description)],
        ...course.lessons.map((lesson) => [
          path + '/' + lesson.id,
          academyPage(lesson.title, lesson.summary || course.description),
        ]),
      ];
    }),
  ),
  ...Object.fromEntries(
    benchGuides.map((guide) => [
      '/academia/dicas/' + guide.id,
      academyPage(guide.title, 'Dicas de bancada para pintura de miniaturas.'),
    ]),
  ),
  '/academia/dicas/todos': academyPages['/academia/dicas'],
  ...Object.fromEntries(
    projectGroups.map((group) => [
      '/academia/projetos/' + group.id,
      academyPage(group.title, 'Projetos de pintura de miniaturas por estilo.'),
    ]),
  ),
  '/academia/projetos/todos': academyPage(
    'Projetos por estilo',
    'Encontre vídeos de pintura de miniaturas por estilo.',
  ),
  ...Object.fromEntries(
    (courses.find((course) => course.id === 'materiais')?.lessons ?? []).map(
      (lesson) => [
        '/academia/materiais/' + lesson.id,
        academyPage(lesson.title, 'Materiais e objetivos desta etapa da pintura.'),
      ],
    ),
  ),
};
