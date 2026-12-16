import {
  allSkillNodes,
  courseLessonIdFromSkillNode,
  findSkillNodeByCourseLesson,
  skillCheckpointStorageKey,
  type SkillNodeSpec,
} from '../domain/academy/skill-tree';
import { readLocalStringArray } from './local-string-list';
import { withStorageLock } from './storage-lock';

export const academyLessonsStorageKey = 'minipaint:academy:v1';
export const skillTreeStorageKey = 'minipaint:skill-tree:v1';
export const skillTreeStepsStorageKey = 'minipaint:skill-tree-steps:v1';
export const checklistStorageKey = 'minipaint:material-roadmap-checklist:v1';
export const academyResumeStorageKey = 'minipaint:academy-resume:v1';
export const academyProgressEventName = 'minipaint:academy-progress';

const nodeById = new Map(allSkillNodes.map((node) => [node.id, node]));

function emitAcademyProgressChange() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(academyProgressEventName));
}

export function subscribeAcademyProgress(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (event: StorageEvent) => {
    if (
      event.storageArea === localStorage &&
      (event.key === academyLessonsStorageKey ||
        event.key === skillTreeStorageKey ||
        event.key === skillTreeStepsStorageKey ||
        event.key === null)
    ) {
      listener();
    }
  };
  const onCustom = () => listener();
  window.addEventListener('storage', onStorage);
  window.addEventListener(academyProgressEventName, onCustom);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(academyProgressEventName, onCustom);
  };
}

export function readCompletedCourseLessons(): string[] {
  return readLocalStringArray(academyLessonsStorageKey);
}

export function readCompletedSkillIds(): string[] {
  const skills = new Set(readLocalStringArray(skillTreeStorageKey));
  // Qualquer aula já concluída nos cursos também reflete no Roadmap automaticamente.
  for (const lessonId of readCompletedCourseLessons()) {
    const linked = findSkillNodeByCourseLesson(lessonId);
    if (linked) skills.add(linked.id);
  }
  return [...skills];
}

export function migrateSkillStepKeys(rawKeys: readonly string[]): string[] {
  const out = new Set<string>();
  for (const raw of rawKeys) {
    const sep = raw.indexOf(':');
    if (sep <= 0) {
      out.add(raw);
      continue;
    }
    const nodeId = raw.slice(0, sep);
    const suffix = raw.slice(sep + 1);
    const node = nodeById.get(nodeId);
    if (node && /^\d+$/.test(suffix)) {
      const idx = Number(suffix);
      if (idx >= 0 && idx < node.checkpointIds.length) {
        out.add(skillCheckpointStorageKey(node, idx));
        continue;
      }
    }
    out.add(raw);
  }
  return [...out];
}

export function readCompletedSkillSteps(): string[] {
  return migrateSkillStepKeys(readLocalStringArray(skillTreeStepsStorageKey));
}

export async function toggleAcademyCourseLesson(
  courseLessonId: string,
  mark: boolean,
): Promise<string[]> {
  let updatedLessons: string[] = [];
  await withStorageLock(academyLessonsStorageKey, () => {
    const current = readCompletedCourseLessons().filter(
      (id) => id !== courseLessonId,
    );
    updatedLessons = mark ? [...current, courseLessonId] : current;
    localStorage.setItem(
      academyLessonsStorageKey,
      JSON.stringify(updatedLessons),
    );

    const linkedSkill = findSkillNodeByCourseLesson(courseLessonId);
    if (linkedSkill) {
      const currentSkills = readLocalStringArray(skillTreeStorageKey).filter(
        (id) => id !== linkedSkill.id,
      );
      const nextSkills = mark
        ? [...currentSkills, linkedSkill.id]
        : currentSkills;
      localStorage.setItem(skillTreeStorageKey, JSON.stringify(nextSkills));
    }
  });
  emitAcademyProgressChange();
  return updatedLessons;
}

export async function toggleRoadmapSkillCompletion(
  node: SkillNodeSpec,
  mark: boolean,
): Promise<string[]> {
  let updatedSkills: string[] = [];
  await withStorageLock(academyLessonsStorageKey, () => {
    const currentSkills = readLocalStringArray(skillTreeStorageKey).filter(
      (id) => id !== node.id,
    );
    updatedSkills = mark ? [...currentSkills, node.id] : currentSkills;
    localStorage.setItem(skillTreeStorageKey, JSON.stringify(updatedSkills));

    const linkedLessonId = courseLessonIdFromSkillNode(node);
    if (linkedLessonId) {
      const currentLessons = readCompletedCourseLessons().filter(
        (id) => id !== linkedLessonId,
      );
      const nextLessons = mark
        ? [...currentLessons, linkedLessonId]
        : currentLessons;
      localStorage.setItem(
        academyLessonsStorageKey,
        JSON.stringify(nextLessons),
      );
    }
  });
  emitAcademyProgressChange();
  return updatedSkills;
}

export function writeCompletedSkillSteps(nextSteps: readonly string[]) {
  localStorage.setItem(skillTreeStepsStorageKey, JSON.stringify(nextSteps));
  emitAcademyProgressChange();
}

export async function resetRoadmapProgress(): Promise<void> {
  await withStorageLock(academyLessonsStorageKey, () => {
    const linkedLessonIds = new Set(
      allSkillNodes
        .map(courseLessonIdFromSkillNode)
        .filter((id): id is string => Boolean(id)),
    );
    const remainingLessons = readCompletedCourseLessons().filter(
      (id) => !linkedLessonIds.has(id),
    );
    localStorage.setItem(
      academyLessonsStorageKey,
      JSON.stringify(remainingLessons),
    );
    localStorage.setItem(skillTreeStorageKey, JSON.stringify([]));
    localStorage.setItem(skillTreeStepsStorageKey, JSON.stringify([]));
  });
  emitAcademyProgressChange();
}

export type AcademyBackupPayload = {
  lessons: string[];
  skills: string[];
  skillSteps: string[];
  starterKit: string[];
  resume?: string;
};

export function isAcademyBackupPayload(
  value: unknown,
): value is AcademyBackupPayload {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<AcademyBackupPayload>;
  const isStringList = (arr: unknown) =>
    Array.isArray(arr) &&
    arr.length <= 500 &&
    arr.every((item) => typeof item === 'string' && item.length <= 160);
  return (
    isStringList(row.lessons) &&
    isStringList(row.skills) &&
    isStringList(row.skillSteps) &&
    isStringList(row.starterKit) &&
    (row.resume === undefined ||
      (typeof row.resume === 'string' && row.resume.length <= 120))
  );
}

export function readAcademyBackup(): AcademyBackupPayload {
  let resume: string | undefined;
  try {
    const raw = localStorage.getItem(academyResumeStorageKey);
    if (raw) resume = raw;
  } catch {
    resume = undefined;
  }
  return {
    lessons: readCompletedCourseLessons(),
    skills: readLocalStringArray(skillTreeStorageKey),
    skillSteps: readCompletedSkillSteps(),
    starterKit: readLocalStringArray(checklistStorageKey),
    ...(resume ? { resume } : {}),
  };
}

export function restoreAcademyBackup(incoming: AcademyBackupPayload): void {
  const mergeList = (existing: string[], added: string[]) => [
    ...new Set([...existing, ...added]),
  ];
  localStorage.setItem(
    academyLessonsStorageKey,
    JSON.stringify(mergeList(readCompletedCourseLessons(), incoming.lessons)),
  );
  localStorage.setItem(
    skillTreeStorageKey,
    JSON.stringify(
      mergeList(readLocalStringArray(skillTreeStorageKey), incoming.skills),
    ),
  );
  localStorage.setItem(
    skillTreeStepsStorageKey,
    JSON.stringify(
      mergeList(readCompletedSkillSteps(), migrateSkillStepKeys(incoming.skillSteps)),
    ),
  );
  localStorage.setItem(
    checklistStorageKey,
    JSON.stringify(
      mergeList(readLocalStringArray(checklistStorageKey), incoming.starterKit),
    ),
  );
  if (incoming.resume && !localStorage.getItem(academyResumeStorageKey)) {
    localStorage.setItem(academyResumeStorageKey, incoming.resume);
  }
  emitAcademyProgressChange();
}
