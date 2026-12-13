import { beforeEach, describe, expect, it } from 'vitest';
import {
  academyLessonsStorageKey,
  migrateSkillStepKeys,
  readCompletedSkillIds,
  skillTreeStorageKey,
  toggleAcademyCourseLesson,
  toggleRoadmapSkillCompletion,
} from './academy-progress-store';
import { allSkillNodes } from '../domain/academy/skill-tree';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key) {
      return map.get(key) ?? null;
    },
    key(index) {
      return [...map.keys()][index] ?? null;
    },
    removeItem(key) {
      map.delete(key);
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
  };
}

describe('academy-progress-store synchronization', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
    });
  });

  it('syncs completing a course lesson with its linked roadmap skill and vice versa', async () => {
    await toggleAcademyCourseLesson('fundamentos/prep', true);
    expect(readCompletedSkillIds()).toContain('preparo');

    const celValuesNode = allSkillNodes.find((n) => n.id === 'cel-cinco-tons')!;
    await toggleRoadmapSkillCompletion(celValuesNode, true);
    const savedLessons = JSON.parse(
      localStorage.getItem(academyLessonsStorageKey) ?? '[]',
    ) as string[];
    const savedSkills = JSON.parse(
      localStorage.getItem(skillTreeStorageKey) ?? '[]',
    ) as string[];

    expect(savedLessons).toContain('cel/values');
    expect(savedSkills).toContain('cel-cinco-tons');
  });

  it('migrates legacy numeric checkpoint indices to stable semantic IDs', () => {
    const migrated = migrateSkillStepKeys([
      'preparo:0',
      'preparo:2',
      'cel-blocos:single-light-direction',
    ]);
    expect(migrated).toEqual([
      'preparo:wash-resin',
      'preparo:two-light-primer-coats',
      'cel-blocos:single-light-direction',
    ]);
  });
});
