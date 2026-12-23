import { BenchPainting } from './paint-stages';
import { ART } from '../../art-data';
import { SkillTree } from './skill-tree';
import type { RecipePaint } from '../../domain/color/saved-recipe';
import { formatMessage } from '../../domain/i18n';
import {
  VideoCover,
  CoverImage,
  youtubeEmbedUrl,
  youtubeWatchUrl,
} from '../../ui/media-card';
import { useStudioNotice } from '../../ui/studio-notice';
import { StudioHeading } from '../../ui/studio-heading';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { playStudioSound } from '../../infrastructure/studio-sound';
import { readLocalStringArray } from '../../infrastructure/local-string-list';
import { animateCourseCelebration } from '../../ui/studio-motion';
import { useEffect, useRef, useState } from 'react';
import {
  academyResumeStorageKey,
  checklistStorageKey,
  readCompletedCourseLessons,
  subscribeAcademyProgress,
  toggleAcademyCourseLesson,
  toggleRoadmapSkillCompletion,
} from '../../infrastructure/academy-progress-store';
import { allSkillNodes } from '../../domain/academy/skill-tree';
import { academyPublicPages } from '../../domain/academy/public-pages';
import { applyPageMetadata } from '../../infrastructure/page-metadata';
import {
  navigateStudio,
  onStudioBack,
  readStudioHistory,
  readStudioPath,
  updateStudioHistory,
} from '../../infrastructure/studio-navigation';
import { ArrowLeft, ArrowUpRight, Play, Check } from 'lucide-react';
import {
  academyCourseCover,
  academyLibrary,
  courses,
  starterKitChecklist,
} from '../../domain/academy/courses';
import {
  BenchGuides,
  FirstPaintingGuide,
  WorkshopContent,
  workshopSections,
  type WorkshopSection,
} from './academy-workshop';
import { addPaintsToBudgetDraft } from '../../infrastructure/material-cost-draft-store';
import '../../ui/tool-panels.css';
import './academy.css';
type AcademyView =
  | 'home'
  | 'roadmap'
  | 'courses'
  | 'tips'
  | 'guide'
  | 'course'
  | 'bench'
  | WorkshopSection;

const segments = {
  home: '',
  roadmap: 'trilha',
  courses: 'cursos',
  tips: 'dicas',
  guide: 'dicas',
  bench: 'bancada',
  course: 'cursos',
  projects: 'projetos',
} as const;

// Legacy destinations removed in the closed Figma file land on the
// screen that absorbed them, never on a dead end.
const legacySegments: Record<string, AcademyView> = {
  biblioteca: 'tips',
  treinos: 'projects',
};

function readRoute() {
  const path = '/' + readStudioPath().split('?')[0]!.replace(/\/+$/, '');
  const [, , section, courseId, lessonId] = path.split('/');
  const workshop = (Object.keys(workshopSections) as WorkshopSection[]).find(
    (key) => segments[key] === section,
  );
  const legacyMaterials = section === 'materiais';
  const view: AcademyView =
    legacySegments[section ?? ''] ??
    workshop ??
    (section === segments.roadmap
      ? 'roadmap'
      : section === segments.bench
        ? 'bench'
        : section === segments.courses
          ? courseId
            ? 'course'
            : 'courses'
          : section === segments.tips
            ? courseId === 'primeira-pintura'
              ? 'guide'
              : 'tips'
            : section === 'primeira-miniatura' || legacyMaterials
              ? 'course'
              : 'home');
  const resolvedCourseId = legacyMaterials ? 'materiais' : courseId;
  const resolvedLessonSlug = legacyMaterials ? courseId : lessonId;
  const course =
    courses.find((item) => item.id === resolvedCourseId) ?? courses[0]!;
  return {
    sectionId: courseId,
    hasLesson: Boolean(
      resolvedLessonSlug &&
      course.lessons.some((item) => item.id === resolvedLessonSlug),
    ),
    available:
      [
        '/academia',
        '/academia/projetos',
        '/academia/materiais',
        '/academia/biblioteca',
        '/academia/treinos',
      ].includes(path) || Object.hasOwn(academyPublicPages, path),
    view,
    courseId: course.id,
    lessonIndex: Math.max(
      0,
      course.lessons.findIndex((item) => item.id === resolvedLessonSlug),
    ),
  };
}

const moduleGroups = [
  {
    group: 'learn',
    items: [
      { view: 'roadmap', image: ART['/artwork/academia/cavaleiros.webp']! },
      { view: 'courses', image: ART['/artwork/academia/grupo.webp']! },
      { view: 'kit', image: ART['/artwork/academia/pinceis-tintas.webp']! },
    ],
  },
  {
    group: 'practice',
    items: [{ view: 'projects', image: ART['/artwork/academia/grupo.webp']! }],
  },
  {
    group: 'consult',
    items: [
      { view: 'tips', image: ART['/artwork/academia/pincel-seco-ruina.webp']! },
      { view: 'bench', image: ART['/artwork/academia/etapas/orc-luzes.webp']! },
    ],
  },
] as const;

function readChecklist(): string[] {
  return readLocalStringArray(checklistStorageKey);
}

function readResume() {
  try {
    return localStorage.getItem(academyResumeStorageKey);
  } catch {
    return null;
  }
}

function readProgress(): string[] {
  return readCompletedCourseLessons();
}
export function Academy({
  onFind,
  onPrimer,
  onShading,
  onMixer,
  onAi,
  onColors,
  onRecipe,
  onOpenInventory,
  onOpenBudget,
}: {
  onFind: (hex: string) => void;
  onPrimer: () => void;
  onShading: () => void;
  onMixer: () => void;
  onAi?: () => void;
  onColors?: () => void;
  onRecipe: (paints: RecipePaint[]) => void;
  onOpenInventory?: (tab: 'tintas' | 'quero-comprar') => void;
  onOpenBudget?: () => void;
}) {
  const [{ view, courseId, lessonIndex, available, hasLesson }, setRoute] =
    useState(readRoute);
  const sectionHeading = useRef<HTMLParagraphElement>(null);
  const firstModule = useRef<HTMLButtonElement>(null);
  const [playingVideo, setPlayingVideo] = useState<string>();
  const [done, setDone] = useState(readProgress);
  const [storedResume] = useState(readResume);
  const [labChoice, setLabChoice] = useState<Record<string, string>>({});
  const [kitChecks, setKitChecks] = useState(readChecklist);
  const notify = useStudioNotice();
  const tipHeading = useRef<HTMLHeadingElement>(null);
  const course = courses.find((c) => c.id === courseId) ?? courses[0]!;
  // /academia/cursos/materiais é a tela do kit (aula de pincéis e
  // tintas em largura total); a aula em si usa a sequência do curso.
  const effectiveLessonIndex =
    view === 'course' && course.id === 'materiais' && !hasLesson
      ? Math.max(
          0,
          course.lessons.findIndex((item) => item.id === 'primeira-pintura'),
        )
      : lessonIndex;
  const lesson = course.lessons[effectiveLessonIndex] ?? course.lessons[0]!;
  const id = course.id + '/' + lesson.id;
  const lastLesson = view === 'course' && available ? id : storedResume;
  const video = lesson.video;
  const lessonCover =
    course.id === 'fundamentos' && lesson.id === 'prep'
      ? ART['/artwork/academia/cavaleiro-primer.webp']!
      : course.id === 'fundamentos' && lesson.id === 'brush-control'
        ? ART['/artwork/academia/gota-azul.webp']!
        : course.id === 'materiais' && lesson.id === 'primeira-pintura'
          ? !hasLesson
            ? ART['/artwork/academia/potes-pinceis.webp']!
            : ART['/artwork/academia/pinceis-tintas.webp']!
          : undefined;
  const viewed = course.lessons.filter((item) =>
    done.includes(course.id + '/' + item.id),
  ).length;
  const nextLesson = course.lessons[effectiveLessonIndex + 1];
  const [lastCourseId, lastLessonId] = (lastLesson ?? '').split('/');
  const resumeCourse = courses.find((entry) => entry.id === lastCourseId);
  const lastIndex =
    resumeCourse?.lessons.findIndex((entry) => entry.id === lastLessonId) ?? -1;
  const pending = (entry: { id: string }) =>
    !done.includes(lastCourseId + '/' + entry.id);
  const lessons = resumeCourse?.lessons ?? [];
  const resumeLesson =
    lastIndex >= 0
      ? (lessons.slice(lastIndex).find(pending) ??
        lessons.slice(0, lastIndex).find(pending))
      : undefined;
  const resumeCompletedCourse =
    lastIndex >= 0 && !resumeLesson && resumeCourse ? resumeCourse : undefined;
  const resumeIndex = resumeLesson ? lessons.indexOf(resumeLesson) : 0;
  useEffect(() => {
    if (view !== 'course' || !available) return;
    try {
      localStorage.setItem(academyResumeStorageKey, id);
    } catch {
      // The current lesson can still be used during this visit.
    }
  }, [view, id, available]);
  useEffect(() => {
    const syncProgress = () => setDone(readProgress());
    const unsubAcademy = subscribeAcademyProgress(syncProgress);
    function syncChecklist(event: StorageEvent) {
      if (
        event.storageArea === localStorage &&
        (event.key === checklistStorageKey || event.key === null)
      ) {
        setKitChecks(readChecklist());
      }
    }
    window.addEventListener('storage', syncChecklist);
    return () => {
      unsubAcademy();
      window.removeEventListener('storage', syncChecklist);
    };
  }, []);
  useEffect(() => {
    function restore() {
      setPlayingVideo(undefined);
      setRoute(readRoute());
      const focusId = readStudioHistory().academyFocusId;
      requestAnimationFrame(() => {
        const origin =
          typeof focusId === 'string' ? document.getElementById(focusId) : null;
        (
          origin ??
          sectionHeading.current ??
          tipHeading.current ??
          firstModule.current
        )?.focus();
      });
    }
    return onStudioBack(restore);
  }, []);
  useEffect(() => {
    function syncMetadata() {
      const path = '/' + readStudioPath().split('?')[0]!.replace(/\/+$/, '');
      if (!path.startsWith('/academia/')) return;
      // Legacy Biblioteca/Treinos paths show the absorbing screen, so
      // their metadata is that screen's canonical entry.
      const legacyCanonical: Record<string, string> = {
        '/academia/biblioteca': '/academia/dicas',
        '/academia/treinos': '/academia/projetos',
      };
      const canonical = legacyCanonical[path] ?? path;
      const entry = academyPublicPages[canonical];
      if (entry) applyPageMetadata(entry.title, entry.description, canonical);
      else if (!readRoute().available)
        applyPageMetadata('Página indisponível | Pincel Guia');
    }
    syncMetadata();
    window.addEventListener('popstate', syncMetadata);
    window.addEventListener('studio-navigate', syncMetadata);
    return () => {
      window.removeEventListener('popstate', syncMetadata);
      window.removeEventListener('studio-navigate', syncMetadata);
    };
  }, []);

  const { t } = useStudioPreferences();
  const fallbackBack =
    view === 'course'
      ? t.academyExtra.backToCourses
      : t.academyExtra.backToAcademy;
  const returnPoint = readStudioHistory().academyReturn;
  const projectSlug =
    view === 'projects'
      ? readStudioPath().split('?')[0]?.split('/')[2]
      : undefined;
  const kitMode = view === 'course' && course.id === 'materiais' && !hasLesson;
  const coursePage = view === 'course' && !hasLesson && !kitMode;
  const heading =
    view === 'home'
      ? {
          title: t.academy.homeTitle,
          description: t.academy.homeDesc,
        }
      : view === 'roadmap'
        ? { title: 'Seu caminho na pintura', description: '' }
        : view === 'courses'
          ? {
              title: t.academy.coursesTitle,
              description: t.academy.coursesDesc,
            }
          : view === 'course'
            ? kitMode
              ? {
                  title: lesson.title,
                  description:
                    'Escolha o que realmente precisa comprar em cada etapa.',
                }
              : coursePage
                ? {
                    title: course.title,
                    description:
                      course.id === 'fundamentos'
                        ? '10 aulas em ordem, do primer à primeira miniatura pintada.'
                        : course.description,
                  }
                : {
                    title: lesson.title,
                    description:
                      course.id === 'materiais'
                        ? ''
                        : lesson.id === 'prep'
                          ? 'Prepare a peça para receber a tinta.'
                          : lesson.id === 'brush-control'
                            ? 'Carga, ponta e pressão sem inundar o relevo.'
                            : lesson.summary || course.description,
                  }
            : view === 'tips'
              ? {
                  title: 'Dicas e manuais',
                  description: t.academy.tipsDesc,
                }
              : view === 'guide'
                ? {
                    title: 'Guia · Primeira pintura',
                    description:
                      'Passo a passo curto para pintar a primeira miniatura sem travar no meio.',
                  }
                : view === 'bench'
                  ? {
                      title: 'Busto de orc',
                      description:
                        'Siga as etapas em ordem. Toque na foto para ver a aplicação. As cores são referências visuais.',
                    }
                  : projectSlug === 'anime'
                    ? {
                        title: 'Projetos de anime',
                        description:
                          'Demonstrações completas de personagens de anime, com busca por idioma.',
                      }
                    : workshopSections[view];

  function navigate(
    next: AcademyView,
    nextCourse?: string,
    index = 0,
    parent = false,
    topic?: string,
  ) {
    if (view === 'home' && next !== 'home') {
      const trigger = document.activeElement;
      if (trigger instanceof HTMLElement && trigger.id) {
        updateStudioHistory({ academyFocusId: trigger.id });
      }
    }
    const collection = courses.find((item) => item.id === nextCourse);
    const slug = [
      'academia',
      segments[next],
      collection?.id,
      index >= 0 ? collection?.lessons[index]?.id : undefined,
      topic,
    ]
      .filter(Boolean)
      .join('/');
    const path = '/' + slug;
    if (path !== location.pathname || location.hash || location.search) {
      if (parent) navigateStudio(path, null, true);
      else {
        const sameCourse =
          next === 'course' && view === 'course' && nextCourse === courseId;
        const label =
          view === 'home'
            ? t.academyExtra.backToAcademy
            : view === 'courses'
              ? t.academyExtra.backToCourses
              : view === 'course'
                ? t.academyExtra.backToLesson
                : view === 'tips'
                  ? t.academyExtra.backToTips
                  : view === 'projects'
                    ? t.academyExtra.backToProjects
                    : t.common.back;
        navigateStudio(path, {
          academyReturn: {
            label: sameCourse ? t.academyExtra.backToLesson : label,
          },
        });
      }
      setPlayingVideo(undefined);
      setRoute(readRoute());
    }
    requestAnimationFrame(() =>
      (
        (next === view ? tipHeading.current : sectionHeading.current) ??
        firstModule.current
      )?.focus(),
    );
  }

  function toggleKitCheck(item: string, checked: boolean) {
    const update = (current: string[]) =>
      checked
        ? [...new Set([...current, item])]
        : current.filter((entry) => entry !== item);
    try {
      const next = update(readChecklist());
      localStorage.setItem(checklistStorageKey, JSON.stringify(next));
      setKitChecks(next);
    } catch {
      setKitChecks(update);
      notify(t.academyExtra.checklistError, true);
    }
  }

  function chooseTip(nextCourse: string, index: number) {
    navigate(view, nextCourse, index);
  }

  const currentTool = lesson.tool
    ? {
        primer: { action: onPrimer, label: t.academyExtra.primerTool },
        mixer: { action: onMixer, label: t.academyExtra.mixerTool },
        shading: {
          action: onShading,
          label: t.academyExtra.shadingTool,
        },
      }[lesson.tool]
    : undefined;
  const completeButtonRef = useRef<HTMLButtonElement>(null);
  const finishedCourseCount = course.lessons.filter((item) =>
    done.includes(`${course.id}/${item.id}`),
  ).length;
  const courseFinished = finishedCourseCount === course.lessons.length;

  async function toggle() {
    const mark = !done.includes(id);
    const apply = (current: string[]) => {
      const others = current.filter((lesson) => lesson !== id);
      return mark ? [...others, id] : others;
    };
    let updated: string[] = [];
    try {
      updated = await toggleAcademyCourseLesson(id, mark);
      const linkedNode = allSkillNodes.find(
        (node) => node.lessonPath === `/academia/cursos/${id}`,
      );
      if (linkedNode) await toggleRoadmapSkillCompletion(linkedNode, mark);
      setDone(updated);
    } catch {
      updated = apply(done);
      setDone(apply);
      notify(t.common.sessionOnlyStorage, true);
    }
    if (mark) {
      const completedCourseNow = course.lessons.every((item) =>
        updated.includes(`${course.id}/${item.id}`),
      );
      animateCourseCelebration(completeButtonRef.current, completedCourseNow);
      if (completedCourseNow) {
        playStudioSound('complete');
        notify(
          formatMessage(t.academyExtra.completedTrackToast, {
            title: course.title,
          }),
        );
      } else {
        playStudioSound('success');
      }
    }
  }
  const courseRail = (
    <aside className="academy-lesson-list">
      <div className="academy-playlist-head">
        <h2>{t.academyExtra.courseContentTitle}</h2>
        <div className="academy-playlist-meta">
          <span>{t.academyExtra.seenProgressAria}</span>
          <strong>
            {viewed} de {course.lessons.length}
          </strong>
        </div>
        <progress
          value={viewed}
          max={course.lessons.length}
          aria-label={t.academyExtra.seenProgressAria}
        />
        <span className="sr-only">
          {formatMessage(t.academyExtra.seenSummary, {
            viewed,
            total: course.lessons.length,
          })}
        </span>
      </div>
      <ol>
        {course.lessons.map((item, index) => {
          const finished = done.includes(course.id + '/' + item.id);
          const active =
            item.id ===
            (coursePage
              ? (course.lessons.find(
                  (entry) => !done.includes(course.id + '/' + entry.id),
                )?.id ?? lesson.id)
              : lesson.id);
          return (
            <li key={item.id}>
              <button
                aria-current={active ? 'step' : undefined}
                data-active={active ? 'true' : undefined}
                onClick={() => chooseTip(course.id, index)}
              >
                <span
                  className="academy-lesson-status"
                  data-done={finished ? 'true' : undefined}
                  aria-hidden="true"
                >
                  {finished ? (
                    <Check size={20} aria-hidden="true" />
                  ) : (
                    String(index + 1).padStart(2, '0')
                  )}
                </span>
                <span className="academy-lesson-name">
                  {item.title}
                  {finished && <span className="sr-only">, vista</span>}
                </span>
                <span className="academy-lesson-state" aria-hidden="true">
                  {finished ? 'Vista' : active ? 'Atual' : 'Pendente'}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </aside>
  );
  const materialsRail = (
    <aside className="academy-lesson-list academy-lesson-list--panel">
      <div className="academy-playlist-head">
        <h2>Sequência do curso</h2>
        <p className="academy-playlist-count">
          {viewed} de {course.lessons.length}{' '}
          {viewed === 1 ? 'aula concluída' : 'aulas concluídas'}
        </p>
      </div>
      <ol>
        {course.lessons.map((item, index) => {
          const finished = done.includes(course.id + '/' + item.id);
          const active =
            item.id ===
            (coursePage
              ? (course.lessons.find(
                  (entry) => !done.includes(course.id + '/' + entry.id),
                )?.id ?? lesson.id)
              : lesson.id);
          return (
            <li key={item.id}>
              <button
                aria-current={active ? 'step' : undefined}
                data-active={active ? 'true' : undefined}
                onClick={() => chooseTip(course.id, index)}
              >
                <span
                  className="academy-lesson-status"
                  data-done={finished ? 'true' : undefined}
                  aria-hidden="true"
                >
                  {finished ? (
                    <Check size={20} aria-hidden="true" />
                  ) : (
                    String(index + 1).padStart(2, '0')
                  )}
                </span>
                <span className="academy-lesson-name">
                  {item.title}
                  {finished && <span className="sr-only">, vista</span>}
                </span>
                <span className="academy-lesson-state" aria-hidden="true">
                  {finished ? 'Vista' : active ? 'Atual' : 'Pendente'}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <div className="academy-sequence-note">
        <strong>Diluição para a base</strong>
        <p>
          Use tinta cremosa em duas demãos finas. Preserve o relevo e espere
          secar entre camadas.
        </p>
      </div>
    </aside>
  );
  if (!available) {
    return (
      <div className="tool-page academy" data-view="unavailable">
        <button
          type="button"
          className="page-back"
          aria-label={t.academyExtra.backToAcademy}
          onClick={() => navigate('home')}
        >
          <ArrowLeft size={20} aria-hidden="true" />
          Academia
        </button>
        <StudioHeading
          title={t.notFoundTitle}
          description={t.academyExtra.unavailableDesc}
        />
        <div className="academy-unavailable-actions">
          <button
            type="button"
            className="tool-secondary"
            onClick={() => navigateStudio('/buscar')}
          >
            Buscar na Academia
          </button>
          <button
            type="button"
            className="tool-secondary"
            onClick={() => navigate('courses')}
          >
            Ver cursos
          </button>
          <button
            type="button"
            className="tool-primary"
            onClick={() => navigate('home')}
          >
            {t.academyExtra.backToAcademy}
          </button>
        </div>
      </div>
    );
  }

  const backShort =
    view === 'home' ? 'Início' : view === 'course' ? 'Cursos' : 'Academia';
  return (
    <div className="tool-page academy" data-view={view}>
      <button
        type="button"
        className="page-back"
        aria-label={
          view === 'home'
            ? 'Voltar ao início'
            : (returnPoint?.label ?? fallbackBack)
        }
        onClick={() => {
          if (view === 'home') navigateStudio('/');
          else if (returnPoint) history.back();
          else
            navigate(
              view === 'course' ? 'courses' : 'home',
              undefined,
              0,
              true,
            );
        }}
      >
        <ArrowLeft size={20} aria-hidden="true" />
        {backShort}
      </button>
      <StudioHeading
        headingRef={view === 'home' ? undefined : sectionHeading}
        title={heading.title}
        description={heading.description}
        guide={view === 'roadmap' ? t.guides.academyRoadmap : undefined}
      />
      {view === 'course' && !coursePage && course.id !== 'materiais' && (
        <p className="academy-course-step">
          {t.academyExtra.lessonLabel}{' '}
          {String(effectiveLessonIndex + 1).padStart(2, '0')} /{' '}
          {course.lessons.length} · {course.title}
        </p>
      )}
      {kitMode && (
        <p className="academy-course-step">
          Aula {String(effectiveLessonIndex + 1).padStart(2, '0')} /{' '}
          {course.lessons.length} · {course.title}
        </p>
      )}
      {view === 'tips' && (
        <div
          className="tool-modes academy-bench-tabs"
          role="group"
          aria-label={t.academyExtra.modules.tips.title}
        >
          <button
            type="button"
            aria-pressed={true}
            onClick={() => navigate('tips', undefined, 0, true)}
          >
            {t.academy.tipsTitle}
          </button>
          <button
            type="button"
            aria-label={t.academyExtra.cardsBtn}
            aria-pressed={false}
            onClick={() => navigate('bench')}
          >
            Fichas e etapas
          </button>
        </div>
      )}
      {view === 'home' && (
        <section
          className="academy-panel"
          aria-label={
            resumeLesson
              ? t.academyExtra.resumeCourse
              : t.academyExtra.firstMini
          }
        >
          <h2>
            {resumeLesson
              ? t.academyExtra.resumeCourse
              : resumeCompletedCourse
                ? formatMessage(t.academyExtra.completedResumeTitle, {
                    title: resumeCompletedCourse.title,
                  })
                : t.academyExtra.firstMini}
          </h2>
          <p>
            {resumeLesson && resumeCourse
              ? `${resumeLesson.title} · ${resumeCourse.title}`
              : resumeCompletedCourse
                ? t.academyExtra.completedResumeDesc
                : 'Comece pelo curso de Fundamentos e pinte a primeira peça em ordem.'}
          </p>
          {(resumeLesson || resumeCompletedCourse) && resumeCourse && (
            <div className="academy-banner-progress">
              <div className="academy-banner-progress-row">
                <span>Progresso do curso</span>
              </div>
              <div
                className="academy-progress-track"
                role="progressbar"
                aria-label="Progresso do curso"
                aria-valuemin={0}
                aria-valuemax={resumeCourse.lessons.length}
                aria-valuenow={
                  resumeCourse.lessons.filter((entry) =>
                    done.includes(resumeCourse.id + '/' + entry.id),
                  ).length
                }
              >
                <span
                  className="academy-progress-fill"
                  style={{
                    width: `${Math.round(
                      (resumeCourse.lessons.filter((entry) =>
                        done.includes(resumeCourse.id + '/' + entry.id),
                      ).length /
                        resumeCourse.lessons.length) *
                        100,
                    )}%`,
                  }}
                />
              </div>
            </div>
          )}
          <div className="academy-panel-actions">
            <button
              id="academy-first-lesson"
              className="tool-primary"
              onClick={() =>
                navigate(
                  'course',
                  resumeLesson || resumeCompletedCourse
                    ? resumeCourse?.id
                    : 'fundamentos',
                  resumeLesson ? (resumeIndex ?? 0) : 0,
                )
              }
            >
              {resumeLesson
                ? t.academyExtra.continueWhereLeft
                : resumeCompletedCourse
                  ? t.academyExtra.reviewCourseBtn
                  : t.academyExtra.startFundamentals}
            </button>
          </div>
        </section>
      )}
      {view === 'home' && (
        <div
          className="academy-hub-groups"
          aria-label={t.academyExtra.modulesRegion}
          role="region"
        >
          {moduleGroups.map(({ group, items }, groupIndex) => (
            <section
              key={group}
              className="academy-hub-group"
              data-group={group}
              aria-labelledby={`academy-group-${group}`}
            >
              <h2
                id={`academy-group-${group}`}
                className="academy-hub-group-title"
              >
                {t.academyExtra.groups[group]}
              </h2>
              <div
                className="academy-media-grid"
                data-columns={
                  group === 'learn' ? 3 : group === 'practice' ? 1 : 2
                }
              >
                {items.map(({ view: destination, image }, itemIndex) => {
                  const copy =
                    destination === 'kit'
                      ? {
                          title: 'Kit essencial',
                          description:
                            'O que comprar primeiro, no checklist da aula de Materiais.',
                        }
                      : destination === 'bench'
                        ? {
                            title: 'Fichas e etapas',
                            description:
                              t.academyExtra.modules.bench.description,
                          }
                        : t.academyExtra.modules[destination];
                  return (
                    <button
                      key={destination}
                      type="button"
                      className="academy-media-card"
                      id={'academy-module-' + destination}
                      ref={
                        groupIndex === 0 && itemIndex === 0
                          ? firstModule
                          : undefined
                      }
                      data-module={destination}
                      onClick={() =>
                        destination === 'kit'
                          ? navigate('course', 'materiais', 1)
                          : navigate(destination)
                      }
                    >
                      <span className="academy-media-cover">
                        <CoverImage
                          src={image}
                          width={640}
                          height={360}
                          loading={
                            groupIndex === 0 && itemIndex === 0
                              ? 'eager'
                              : 'lazy'
                          }
                        />
                      </span>
                      <span className="academy-media-copy">
                        <strong>{copy.title}</strong>
                        <small>{copy.description}</small>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
          <a
            className="academy-backup-panel"
            href="/meu-atelie?secao=backup"
            onClick={(event) => {
              event.preventDefault();
              navigateStudio('/meu-atelie?secao=backup');
            }}
          >
            Backup do progresso e das propostas
          </a>
        </div>
      )}
      {view === 'roadmap' && (
        <SkillTree
          onOpenPath={(path) => {
            navigateStudio(path, {
              academyReturn: { label: t.academy.roadmapTitle },
            });
            setRoute(readRoute());
          }}
          onOpenTool={(tool) => {
            if (tool === 'lab') onMixer();
            else if (tool === 'cel') onShading();
            else if (tool === 'ai') onAi?.();
            else if (tool === 'colors') onColors?.();
          }}
          onFindColor={(hex) => onFind(hex)}
          onBack={() => navigate('home')}
        />
      )}
      {view === 'bench' && (
        <BenchPainting
          onRecipe={onRecipe}
          onBackToMaterials={() => navigate('course', 'materiais', 1)}
        />
      )}
      {view === 'guide' && <FirstPaintingGuide />}
      {view === 'courses' && (
        <section className="academy-courses academy-roadmap">
          <ol className="academy-course-grid">
            {courses.map((item) => {
              const finished = item.lessons.filter((tip) =>
                done.includes(item.id + '/' + tip.id),
              ).length;
              const videoCount = item.lessons.filter(
                (entry) => entry.video,
              ).length;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className="academy-media-card"
                    onClick={() => navigate('course', item.id, -1)}
                  >
                    <span className="academy-media-cover">
                      <CoverImage
                        src={academyCourseCover(item.id)}
                        width={640}
                        height={360}
                      />
                    </span>
                    <span className="academy-media-copy">
                      <strong>{item.title}</strong>
                      <small>
                        {videoCount} {t.academyExtra.videosSuffix} ·{' '}
                        {item.level}
                        {finished > 0 &&
                          ` · ${finished}/${item.lessons.length} ${
                            item.lessons.length === 1
                              ? t.academyExtra.lessonSeenSingle
                              : t.academyExtra.lessonSeenPlural
                          }`}
                      </small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          <button
            type="button"
            className="tool-secondary academy-courses-kit"
            onClick={() => navigate('course', 'materiais', -1)}
          >
            {t.academyExtra.seeEssentialKit}
          </button>
        </section>
      )}
      {view === 'projects' && <WorkshopContent section={view} />}
      {view === 'tips' && <BenchGuides />}
      {kitMode && kitChecks.length > 0 && (
        <section
          className="academy-panel"
          aria-label="Marcados vão para Minhas tintas"
        >
          <h2>Marcados vão para Minhas tintas</h2>
          <p>
            O que você marcou no checklist entra em Minhas tintas, em Encontrar
            cores, e já conta para recomendação e mistura. O que falta continua
            podendo ir ao Orçamento.
          </p>
          <ul className="academy-bridge-list">
            {starterKitChecklist
              .filter((entry) => kitChecks.includes(entry))
              .map((entry) => (
                <li key={entry}>{entry} · marcado</li>
              ))}
          </ul>
          {onOpenInventory && (
            <div className="academy-panel-actions">
              <button
                type="button"
                className="tool-primary"
                onClick={() => onOpenInventory('tintas')}
              >
                Ver em Minhas tintas
              </button>
            </div>
          )}
        </section>
      )}
      {coursePage && (
        <div className="academy-layout academy-course-page">
          <section className="academy-lesson">
            <p className="academy-course-step">
              Curso · {course.lessons.length} aulas · {course.level}
              {viewed > 0 && ` · ${viewed} de ${course.lessons.length} vistas`}
            </p>
            <div className="academy-panel-actions">
              <button
                type="button"
                className="tool-primary"
                onClick={() =>
                  navigate(
                    'course',
                    course.id,
                    Math.max(
                      0,
                      course.lessons.findIndex(
                        (item) => !done.includes(course.id + '/' + item.id),
                      ),
                    ),
                  )
                }
              >
                {viewed > 0
                  ? t.academyExtra.continueWhereLeft
                  : 'Começar o curso'}
              </button>
            </div>
            <div className="academy-lesson-block academy-lesson-block--plain">
              <strong className="academy-block-label">Sobre o curso</strong>
              <p>
                {course.id === 'fundamentos'
                  ? 'Você prepara a peça, controla o pincel, monta camadas e termina a primeira miniatura sem pular etapa.'
                  : course.description}
              </p>
            </div>
            <div className="academy-lesson-block academy-lesson-block--plain">
              <strong className="academy-block-label">
                O que você vai aprender
              </strong>
              <p>
                {course.id === 'fundamentos'
                  ? 'Primer, controle e diluição, camadas de base, sombras, luzes e acabamento, cada aula com prática guiada.'
                  : course.lessons.map((item) => item.title).join(', ') + '.'}
              </p>
            </div>
            <div className="academy-lesson-block academy-lesson-block--plain">
              <strong className="academy-block-label">
                Prática no laboratório
              </strong>
              <div className="academy-panel-actions">
                <button
                  type="button"
                  className="tool-secondary"
                  onClick={onMixer}
                >
                  Abrir Misturar tintas
                </button>
              </div>
            </div>
          </section>
          {courseRail}
        </div>
      )}
      {view === 'course' && !coursePage && (
        <div
          className="academy-layout"
          data-wide={kitMode ? 'true' : undefined}
        >
          <section className="academy-lesson academy-watch">
            {video && (
              <div className="academy-video">
                {playingVideo === video.id ? (
                  <iframe
                    title={video.title}
                    src={youtubeEmbedUrl(video.id)}
                    allow="autoplay; encrypted-media; picture-in-picture"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setPlayingVideo(video.id)}
                  >
                    {lessonCover ? (
                      <img src={lessonCover} alt="" />
                    ) : (
                      <VideoCover id={video.id} />
                    )}
                    <span className="academy-play-icon">
                      <Play size={24} aria-hidden="true" />
                    </span>
                    <span className="academy-video-button-label">
                      {t.academyExtra.watchVideo}
                    </span>
                  </button>
                )}
              </div>
            )}
            <p
              ref={tipHeading}
              tabIndex={-1}
              className="academy-player-heading"
            >
              {lesson.title}
            </p>
            {video && (
              <div className="academy-video-credit-row">
                <p className="academy-video-credit">
                  {t.academyExtra.videoLangs[
                    video.language as keyof typeof t.academyExtra.videoLangs
                  ] ?? video.language}{' '}
                  · {lesson.title}
                  <span className="sr-only"> · {video.creator}</span>
                </p>
                <a
                  className="academy-video-link"
                  href={youtubeWatchUrl(video.id)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t.academyExtra.watchYoutube}{' '}
                  <ArrowUpRight size={15} aria-hidden="true" />
                </a>
              </div>
            )}
            <div
              className="academy-lesson-actions"
              data-layout={
                kitMode ? 'kit' : course.id === 'materiais' ? 'pair' : 'stack'
              }
            >
              {course.id === 'materiais' && !kitMode ? (
                <button
                  type="button"
                  className="tool-secondary"
                  onClick={() => navigate('course', 'materiais', -1)}
                >
                  Conferir meu kit
                </button>
              ) : effectiveLessonIndex > 0 ? (
                <button
                  type="button"
                  className="tool-secondary"
                  onClick={() => chooseTip(course.id, effectiveLessonIndex - 1)}
                >
                  <span className="academy-next-label">
                    Aula anterior ·{' '}
                    {course.lessons[effectiveLessonIndex - 1]!.title}
                  </span>
                </button>
              ) : (
                !kitMode && (
                  <button
                    type="button"
                    className="tool-secondary"
                    onClick={() => navigate('home')}
                  >
                    Voltar à Academia
                  </button>
                )
              )}
              {nextLesson && (kitMode || course.id !== 'materiais') && (
                <button
                  type="button"
                  className="tool-secondary"
                  onClick={() => chooseTip(course.id, effectiveLessonIndex + 1)}
                >
                  <span
                    className="academy-next-label"
                    title={`Próxima aula · ${nextLesson.title}`}
                  >
                    Próxima aula · {nextLesson.title}
                  </span>
                </button>
              )}
              {courseFinished && (
                <span className="academy-course-complete-pill" role="status">
                  {t.academy.completedBadge} ({course.lessons.length}/
                  {course.lessons.length})
                </span>
              )}
              <button
                ref={completeButtonRef}
                className={
                  course.id === 'materiais' && !kitMode
                    ? 'tool-primary academy-mark-orange'
                    : 'tool-primary'
                }
                aria-pressed={done.includes(id)}
                onClick={toggle}
              >
                {done.includes(id)
                  ? video
                    ? t.academy.unmarkWatched
                    : t.academy.unmarkRead
                  : course.id === 'materiais'
                    ? 'Marcar como vista'
                    : video
                      ? t.academy.markWatched
                      : t.academy.markRead}
              </button>
            </div>
            {course.id !== 'materiais' && (
              <>
                <div className="academy-lesson-block academy-lesson-block--plain">
                  <strong className="academy-block-label">
                    Resumo da aula
                  </strong>
                  <p>
                    {lesson.id === 'prep'
                      ? 'Remova poeira e resíduos. Uma camada fina de primer ajuda a tinta a aderir sem cobrir os detalhes.'
                      : lesson.id === 'brush-control'
                        ? 'Carga, ponta e pressão: o pincel entrega a tinta onde você manda, sem inundar o relevo.'
                        : lesson.summary}
                  </p>
                </div>
                <div className="academy-lesson-block academy-lesson-block--plain">
                  <strong className="academy-block-label">
                    Prática guiada
                  </strong>
                  <p>
                    {lesson.id === 'prep'
                      ? 'Com a peça limpa e seca, aplique primer para pincel em camada fina. Respeite o tempo de secagem indicado no rótulo.'
                      : lesson.id === 'brush-control'
                        ? 'Exercício: carregue o pincel, tire o excesso na borda da paleta e faça 10 traços finos sem inundar o relevo.'
                        : lesson.drill}
                  </p>
                </div>
              </>
            )}
            {(kitMode ||
              (course.id !== 'materiais' &&
                (lesson.colors ||
                  currentTool ||
                  lesson.resources ||
                  lesson.lab ||
                  lesson.materials))) && (
              <>
                {lesson.lab && (
                  <div className="academy-lesson-block">
                    <strong className="academy-block-label">
                      {lesson.lab.title}
                    </strong>
                    {!kitMode && <p>{lesson.lab.subtitle}</p>}
                    <div
                      className="academy-lab-options"
                      role="group"
                      aria-label={lesson.lab.title}
                    >
                      {lesson.lab.options.map((option) => {
                        const chosen =
                          labChoice[id] ?? lesson.lab!.options[0]!.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            aria-pressed={chosen === option.id}
                            onClick={() =>
                              setLabChoice((current) => ({
                                ...current,
                                [id]: option.id,
                              }))
                            }
                          >
                            {kitMode
                              ? ((
                                  {
                                    base: 'Cor-base',
                                    layer: 'Camadas e luzes',
                                    glaze: 'Glaze',
                                  } as Record<string, string>
                                )[option.id] ?? option.label)
                              : option.label}
                          </button>
                        );
                      })}
                    </div>
                    {(() => {
                      const activeOption =
                        lesson.lab.options.find(
                          (option) => option.id === labChoice[id],
                        ) ?? lesson.lab.options[0]!;
                      return (
                        <div className="academy-lab-answer" aria-live="polite">
                          <strong>{activeOption.summary}</strong>
                          <p>{activeOption.recommendation}</p>
                        </div>
                      );
                    })()}
                  </div>
                )}
                {lesson.materials && (
                  <div
                    className="academy-lesson-block"
                    role="region"
                    aria-label="Lista de materiais"
                  >
                    <strong className="academy-block-label">
                      Comparar materiais desta etapa
                    </strong>
                    <ul className="academy-material-compare">
                      {lesson.materials.map((item) => (
                        <li key={item.name}>
                          <span className="academy-material-copy">
                            <strong>{item.name}</strong>
                            <small>
                              Econômico · {item.economical.name}
                              {' · '}Upgrade · {item.upgrade.name}
                            </small>
                          </span>
                          {(item.upgrade.source ?? item.economical.source) && (
                            <a
                              className="academy-material-source"
                              href={
                                item.upgrade.source ?? item.economical.source
                              }
                              target="_blank"
                              rel="noreferrer"
                            >
                              Ver fonte
                              <span className="sr-only">
                                {' '}
                                de {item.name} (nova aba)
                              </span>
                            </a>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {course.id === 'materiais' && (
                  <div className="academy-lesson-block">
                    <strong className="academy-block-label">
                      {t.academyExtra.starterKitChecklistTitle}
                    </strong>
                    <ul className="academy-kit-checks">
                      {starterKitChecklist.map((entry) => {
                        const checked = kitChecks.includes(entry);
                        return (
                          <li key={entry}>
                            <label className="inline-check">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(event) =>
                                  toggleKitCheck(entry, event.target.checked)
                                }
                              />
                              {entry}
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                    <div className="academy-kit-actions">
                      {onOpenInventory && (
                        <>
                          <button
                            type="button"
                            className="tool-secondary"
                            onClick={() => onOpenInventory('tintas')}
                          >
                            Minhas tintas
                          </button>
                          <button
                            type="button"
                            className="tool-secondary"
                            onClick={() => onOpenInventory('quero-comprar')}
                          >
                            Quero comprar
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="tool-primary"
                        disabled={starterKitChecklist.every((entry) =>
                          kitChecks.includes(entry),
                        )}
                        onClick={async () => {
                          const missing = starterKitChecklist.filter(
                            (entry) => !kitChecks.includes(entry),
                          );
                          try {
                            const result = await addPaintsToBudgetDraft(
                              missing.map((entry) => ({
                                brand: 'Kit essencial',
                                name: entry,
                              })),
                            );
                            notify(
                              result.added
                                ? t.academyExtra.kitItemsAddedToBudget
                                : t.academyExtra.kitItemsAlreadyInBudget,
                            );
                            onOpenBudget?.();
                          } catch {
                            notify(t.common.budgetUpdateError, true);
                          }
                        }}
                      >
                        Levar o que falta ao Orçamento
                      </button>
                    </div>
                  </div>
                )}
                {lesson.colors && (
                  <div className="academy-lesson-block">
                    <strong className="academy-block-label">
                      {t.academyExtra.coursePaletteLabel}
                    </strong>
                    <ul
                      className="academy-palette"
                      aria-label={t.academyExtra.suggestedPaletteAria}
                    >
                      {lesson.colors.map((hex) => (
                        <li key={hex}>
                          <button
                            className="swatch-action"
                            aria-label={`${t.academyExtra.searchPaintAria} ${hex}`}
                            onClick={() => onFind(hex)}
                          >
                            <span
                              className="swatch-block"
                              style={{ background: hex }}
                              aria-hidden="true"
                            />
                            <small>
                              {hex}{' '}
                              <ArrowUpRight size={15} aria-hidden="true" />
                            </small>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {currentTool && !kitMode && (
                  <div className="academy-lesson-block academy-lesson-block--plain">
                    <strong className="academy-block-label">
                      {t.academyExtra.labPracticeTitle}
                    </strong>
                    <div className="academy-panel-actions">
                      <button
                        type="button"
                        className="tool-secondary"
                        onClick={currentTool.action}
                      >
                        {currentTool.label}
                      </button>
                    </div>
                  </div>
                )}
                {lesson.resources && (
                  <div className="academy-lesson-block">
                    <strong className="academy-block-label">
                      {t.academyExtra.complementaryMaterial}
                    </strong>
                    <ResourceLinks resources={lesson.resources} />
                  </div>
                )}
              </>
            )}
          </section>
          {course.id === 'materiais' && !kitMode ? materialsRail : courseRail}
        </div>
      )}
    </div>
  );
}

function ResourceLinks({ resources }: { resources: typeof academyLibrary }) {
  const { t } = useStudioPreferences();
  return (
    <ul className="academy-resources">
      {resources.map((resource) => (
        <li key={resource.url}>
          <a href={resource.url} target="_blank" rel="noreferrer">
            <span>
              <strong>{resource.title}</strong>
              <small>
                {resource.creator} · {resource.format} · {resource.language}
              </small>
            </span>
            <span className="academy-resource-action" aria-hidden="true">
              Abrir PDF
            </span>
            <span className="sr-only">{t.common.opensInNewTab}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
