import { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Compass,
  GitBranch,
  GraduationCap,
  Lock,
  RotateCcw,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  allSkillNodes,
  isSkillUnlocked,
  skillBranchNodes,
  skillBranchOrder,
  skillTrunkNodes,
  type SkillBranchId,
  type SkillNodeSpec,
  type SkillToolTarget,
} from '../../domain/academy/skill-tree';
import { formatMessage } from '../../domain/i18n';
import { readLocalStringArray } from '../../infrastructure/local-string-list';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { playStudioSound } from '../../infrastructure/studio-sound';
import { FilterBar } from '../../ui/filter-bar';
import { animateCourseCelebration, useGsapStagger } from '../../ui/studio-gsap';
import { useStudioNotice } from '../../ui/studio-notice';

const skillStorageKey = 'minipaint:skill-tree:v1';

function readCompletedSkills(): string[] {
  return readLocalStringArray(skillStorageKey);
}

export function SkillTree({
  onOpenPath,
  onOpenTool,
}: {
  onOpenPath: (path: string) => void;
  onOpenTool: (tool: SkillToolTarget) => void;
}) {
  const { t } = useStudioPreferences();
  const st = t.skillTree;
  const notify = useStudioNotice();
  const [completed, setCompleted] = useState<string[]>(readCompletedSkills);
  const [branchFilter, setBranchFilter] = useState<'all' | SkillBranchId>('all');
  const [selectedId, setSelectedId] = useState<string>(() => {
    const saved = new Set(readCompletedSkills());
    return (
      allSkillNodes.find((node) => !saved.has(node.id))?.id ?? 'preparo'
    );
  });
  const treeRef = useRef<HTMLDivElement>(null);
  const completeBtnRef = useRef<HTMLButtonElement>(null);

  const completedSet = useMemo(() => new Set(completed), [completed]);
  const selectedNode: SkillNodeSpec = useMemo(
    () =>
      allSkillNodes.find((item) => item.id === selectedId) ?? allSkillNodes[0]!,
    [selectedId],
  );
  const completedCount = allSkillNodes.filter((n) =>
    completedSet.has(n.id),
  ).length;
  const progressPct = Math.round((completedCount / allSkillNodes.length) * 100);
  const trunkRootDone = completedSet.has('luz-arestas');

  useGsapStagger(treeRef, '.skill-node-card', branchFilter);

  function saveCompleted(next: string[]) {
    setCompleted(next);
    try {
      localStorage.setItem(skillStorageKey, JSON.stringify(next));
    } catch {
      notify(t.common.sessionOnlyStorage, true);
    }
  }

  function toggleComplete(node: SkillNodeSpec) {
    const marking = !completedSet.has(node.id);
    const next = marking
      ? [...new Set([...completed, node.id])]
      : completed.filter((id) => id !== node.id);
    saveCompleted(next);

    if (marking) {
      const nextSet = new Set(next);
      const branchPeers =
        node.branch === 'trunk'
          ? skillTrunkNodes
          : skillBranchNodes[node.branch];
      const finishedBranch = branchPeers.every((item) => nextSet.has(item.id));
      animateCourseCelebration(completeBtnRef.current, finishedBranch);
      if (finishedBranch) {
        playStudioSound('success');
        notify(
          formatMessage(st.branchCompletedToast, {
            branch: st.branchNames[node.branch],
          }),
        );
      } else {
        playStudioSound('tap');
      }
    }
  }

  function resetAll() {
    saveCompleted([]);
    setSelectedId('preparo');
  }

  const branchColumns = skillBranchOrder.filter(
    (b): b is Exclude<SkillBranchId, 'trunk'> => b !== 'trunk',
  );
  const showTrunk = branchFilter === 'all' || branchFilter === 'trunk';
  const visibleBranches =
    branchFilter === 'all'
      ? branchColumns
      : branchFilter === 'trunk'
        ? []
        : branchColumns.filter((b) => b === branchFilter);

  const filterPills = [
    {
      id: 'all',
      label: st.branchAll,
      pressed: branchFilter === 'all',
      onSelect: () => setBranchFilter('all'),
    },
    ...skillBranchOrder.map((branch) => ({
      id: branch,
      label: st.branchNames[branch],
      pressed: branchFilter === branch,
      onSelect: () => setBranchFilter(branch),
    })),
  ];

  const selectedMeta =
    st.nodes[selectedNode.id as keyof typeof st.nodes] ?? st.nodes.preparo;
  const selectedDone = completedSet.has(selectedNode.id);
  const selectedUnlocked = isSkillUnlocked(selectedNode, completedSet);
  const toolTarget = selectedNode.toolTarget;
  const toolLabel = toolTarget ? st.toolNames[toolTarget] : undefined;

  return (
    <div className="skill-tree-workspace">
      <section className="tool-surface skill-tree-overview">
        <div className="studio-card-head">
          <div>
            <h2>{st.progressHeading}</h2>
            <p className="muted">
              {formatMessage(st.progressLabel, {
                done: completedCount,
                total: allSkillNodes.length,
              })}
            </p>
          </div>
          <div className="skill-tree-head-actions">
            <span className="studio-tag-pill is-accent">{progressPct}%</span>
            {completedCount > 0 && (
              <button
                type="button"
                className="tool-secondary tool-compact"
                onClick={resetAll}
              >
                <RotateCcw size={15} aria-hidden="true" />
                {st.resetProgress}
              </button>
            )}
          </div>
        </div>
        <div
          className="skill-tree-progress-track"
          role="progressbar"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={st.progressHeading}
        >
          <span
            className="skill-tree-progress-fill"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <FilterBar
          as="div"
          variant="inline"
          pillsLabel={st.filterLabel}
          pills={filterPills}
          resetLabel={t.common.clearFilter}
        />
      </section>

      <div ref={treeRef} className="tool-surface skill-tree-diagram">
        {showTrunk && (
          <section
            className="skill-tree-trunk-band"
            aria-labelledby="skill-trunk-title"
          >
            <div className="skill-tree-band-head">
              <span className="studio-tag-pill is-neutral">
                <GitBranch size={13} aria-hidden="true" />{' '}
                {st.branchNames.trunk}
              </span>
              <h3 id="skill-trunk-title">{st.trunkHeading}</h3>
              <p className="muted">{st.trunkSubtitle}</p>
            </div>
            <ol className="skill-trunk-track">
              {skillTrunkNodes.map((node, idx) => {
                const copy = st.nodes[node.id as keyof typeof st.nodes];
                const isDone = completedSet.has(node.id);
                const isUnlocked = isSkillUnlocked(node, completedSet);
                const isSelected = selectedNode.id === node.id;
                const stepNum = String(idx + 1).padStart(2, '0');
                return (
                  <li key={node.id} className="skill-trunk-slot">
                    <SkillNodeButton
                      node={node}
                      stepNum={stepNum}
                      title={copy.title}
                      badge={copy.badge}
                      isDone={isDone}
                      isUnlocked={isUnlocked}
                      isSelected={isSelected}
                      doneLabel={st.statusDone}
                      onSelect={() => setSelectedId(node.id)}
                    />
                    {idx < skillTrunkNodes.length - 1 && (
                      <span
                        className={`skill-trunk-connector ${isDone ? 'is-active' : ''}`}
                        aria-hidden="true"
                      />
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        {showTrunk && visibleBranches.length > 0 && (
          <div className="skill-tree-splitter" aria-hidden="true">
            <svg viewBox="0 0 1000 72" preserveAspectRatio="none">
              <defs>
                <linearGradient
                  id="skill-trunk-glow"
                  x1="0%"
                  y1="0%"
                  x2="0%"
                  y2="100%"
                >
                  <stop offset="0%" stopColor="var(--accent-brand)" />
                  <stop offset="100%" stopColor="var(--accent-sky)" />
                </linearGradient>
              </defs>
              <line
                x1="500"
                y1="0"
                x2="500"
                y2="24"
                className={`skill-svg-wire ${trunkRootDone ? 'is-active' : ''}`}
              />
              {visibleBranches.map((branch, idx) => {
                const count = visibleBranches.length;
                const targetX =
                  count === 1
                    ? 500
                    : Math.round(((idx + 0.5) / count) * 1000);
                const d = `M 500 24 C 500 50, ${targetX} 26, ${targetX} 72`;
                const firstBranchNode = skillBranchNodes[branch][0];
                const branchLit =
                  trunkRootDone ||
                  (firstBranchNode && completedSet.has(firstBranchNode.id));
                return (
                  <path
                    key={branch}
                    d={d}
                    className={`skill-svg-wire ${branchLit ? 'is-active' : ''}`}
                  />
                );
              })}
            </svg>
          </div>
        )}

        {visibleBranches.length > 0 && (
          <section
            className="skill-tree-branches-band"
            aria-labelledby="skill-branches-title"
          >
            <div className="skill-tree-band-head">
              <h3 id="skill-branches-title">{st.branchesHeading}</h3>
              <p className="muted">{st.branchesSubtitle}</p>
            </div>
            <div
              className="skill-branches-grid"
              style={{
                ['--branch-cols' as string]: String(visibleBranches.length),
              }}
            >
              {visibleBranches.map((branch, bIdx) => {
                const nodes = skillBranchNodes[branch];
                const branchAccent = nodes[0]?.accent ?? '#ff6b4a';
                const branchDoneCount = nodes.filter((n) =>
                  completedSet.has(n.id),
                ).length;
                return (
                  <div
                    key={branch}
                    className="skill-branch-column"
                    style={{ ['--branch-accent' as string]: branchAccent }}
                  >
                    <header className="skill-branch-header">
                      <strong>{st.branchNames[branch]}</strong>
                      <span className="studio-tag-pill is-neutral">
                        {branchDoneCount}/{nodes.length}
                      </span>
                    </header>
                    <ol className="skill-branch-list">
                      {nodes.map((node, nIdx) => {
                        const copy =
                          st.nodes[node.id as keyof typeof st.nodes];
                        const isDone = completedSet.has(node.id);
                        const isUnlocked = isSkillUnlocked(node, completedSet);
                        const isSelected = selectedNode.id === node.id;
                        const globalIndex = 4 + bIdx * 3 + nIdx + 1;
                        return (
                          <li key={node.id} className="skill-branch-item">
                            <SkillNodeButton
                              node={node}
                              stepNum={String(globalIndex).padStart(2, '0')}
                              title={copy.title}
                              badge={copy.badge}
                              isDone={isDone}
                              isUnlocked={isUnlocked}
                              isSelected={isSelected}
                              doneLabel={st.statusDone}
                              onSelect={() => setSelectedId(node.id)}
                            />
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>

      <section
        className="tool-surface skill-tree-inspector"
        aria-live="polite"
        style={{ ['--inspector-accent' as string]: selectedNode.accent }}
      >
        <div className="studio-card-head">
          <div className="skill-inspector-title-group">
            <div className="skill-inspector-badges">
              <span className="studio-tag-pill is-neutral">
                {st.branchNames[selectedNode.branch]}
              </span>
              <span
                className={`studio-tag-pill ${
                  selectedDone
                    ? 'is-accent'
                    : selectedUnlocked
                      ? 'is-sky'
                      : 'is-neutral'
                }`}
              >
                {selectedDone ? (
                  <>
                    <Check size={13} aria-hidden="true" /> {st.statusDone}
                  </>
                ) : selectedUnlocked ? (
                  <>
                    <Sparkles size={13} aria-hidden="true" />{' '}
                    {st.statusUnlocked}
                  </>
                ) : (
                  <>
                    <Lock size={13} aria-hidden="true" /> {st.statusLocked}
                  </>
                )}
              </span>
            </div>
            <h2>{selectedMeta.title}</h2>
            <p className="skill-inspector-summary">{selectedMeta.summary}</p>
          </div>
          <button
            ref={completeBtnRef}
            type="button"
            className={selectedDone ? 'tool-secondary' : 'tool-primary'}
            onClick={() => toggleComplete(selectedNode)}
          >
            <Check size={17} aria-hidden="true" />
            {selectedDone ? st.completedAction : st.completeAction}
          </button>
        </div>

        <div className="skill-inspector-details">
          <div className="skill-inspector-drill">
            <strong>
              <Compass size={15} aria-hidden="true" /> {st.drillLabel}
            </strong>
            <p>{selectedMeta.drill}</p>
          </div>

          {selectedNode.parentIds.length > 0 && (
            <div className="skill-inspector-lineage">
              <strong>{st.prerequisitesLabel}</strong>
              <div className="skill-lineage-pills">
                {selectedNode.parentIds.map((parentId) => {
                  const parentCopy =
                    st.nodes[parentId as keyof typeof st.nodes];
                  const parentDone = completedSet.has(parentId);
                  return (
                    <button
                      key={parentId}
                      type="button"
                      className={`studio-filter-toggle ${parentDone ? 'is-active' : ''}`}
                      onClick={() => setSelectedId(parentId)}
                    >
                      {parentDone && <Check size={14} aria-hidden="true" />}
                      {parentCopy.title}
                      <ArrowRight size={14} aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="skill-inspector-actions">
          <button
            type="button"
            className="tool-primary"
            onClick={() => onOpenPath(selectedNode.lessonPath)}
          >
            <GraduationCap size={17} aria-hidden="true" />
            {st.openLesson}
          </button>
          {toolTarget && toolLabel && (
            <button
              type="button"
              className="tool-secondary"
              onClick={() => onOpenTool(toolTarget)}
            >
              <Wrench size={16} aria-hidden="true" />
              {formatMessage(st.openTool, { tool: toolLabel })}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

function SkillNodeButton({
  node,
  stepNum,
  title,
  badge,
  isDone,
  isUnlocked,
  isSelected,
  doneLabel,
  onSelect,
}: {
  node: SkillNodeSpec;
  stepNum: string;
  title: string;
  badge: string;
  isDone: boolean;
  isUnlocked: boolean;
  isSelected: boolean;
  doneLabel: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className={`skill-node-card ${isSelected ? 'is-selected' : ''} ${
        isDone ? 'is-done' : isUnlocked ? 'is-unlocked' : 'is-locked'
      }`}
      style={{ ['--node-accent' as string]: node.accent }}
      aria-current={isSelected ? 'step' : undefined}
      onClick={onSelect}
    >
      <span className="skill-node-top">
        <span className="skill-node-num" aria-hidden="true">
          {isDone ? (
            <Check size={14} strokeWidth={2.5} />
          ) : !isUnlocked ? (
            <Lock size={13} />
          ) : (
            stepNum
          )}
        </span>
        <span className="skill-node-badge">
          {isDone ? doneLabel : badge}
        </span>
      </span>
      <strong className="skill-node-title">{title}</strong>
    </button>
  );
}
