import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowUpRight,
  Check,
  FileText,
  GraduationCap,
  Play,
  RotateCcw,
  Wrench,
} from 'lucide-react';
import {
  allSkillNodes,
  isSkillUnlocked,
  skillBranchNodes,
  skillBranchOrder,
  skillCheckpointStorageKey,
  skillTrunkNodes,
  type SkillBranchId,
  type SkillNodeSpec,
  type SkillToolTarget,
} from '../../domain/academy/skill-tree';
import { formatMessage } from '../../domain/i18n';
import {
  readCompletedSkillIds,
  readCompletedSkillSteps,
  resetRoadmapProgress,
  subscribeAcademyProgress,
  toggleRoadmapSkillCompletion,
  writeCompletedSkillSteps,
} from '../../infrastructure/academy-progress-store';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { playStudioSound } from '../../infrastructure/studio-sound';
import { FilterBar } from '../../ui/filter-bar';
import {
  VideoCover,
  youtubeEmbedUrl,
  youtubeWatchUrl,
} from '../../ui/media-card';
import {
  animateCourseCelebration,
  useStaggerEntrance,
} from '../../ui/studio-motion';
import { useStudioNotice } from '../../ui/studio-notice';

export function SkillTree({
  onOpenPath,
  onOpenTool,
  onFindColor,
}: {
  onOpenPath: (path: string) => void;
  onOpenTool: (tool: SkillToolTarget) => void;
  onFindColor?: (hex: string) => void;
}) {
  const { t } = useStudioPreferences();
  const st = t.skillTree;
  const notify = useStudioNotice();
  const [completed, setCompleted] = useState<string[]>(readCompletedSkillIds);
  const [doneSteps, setDoneSteps] = useState<string[]>(readCompletedSkillSteps);
  const [branchFilter, setBranchFilter] = useState<'all' | SkillBranchId>(
    'all',
  );
  const [selectedId, setSelectedId] = useState<string>(() => {
    const saved = new Set(readCompletedSkillIds());
    return allSkillNodes.find((node) => !saved.has(node.id))?.id ?? 'preparo';
  });

  useEffect(() => {
    return subscribeAcademyProgress(() => {
      setCompleted(readCompletedSkillIds());
      setDoneSteps(readCompletedSkillSteps());
    });
  }, []);
  const [playingVideoKey, setPlayingVideoKey] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const treeRef = useRef<HTMLDivElement>(null);
  const completeBtnRef = useRef<HTMLButtonElement>(null);

  const completedSet = useMemo(() => new Set(completed), [completed]);
  const doneStepsSet = useMemo(() => new Set(doneSteps), [doneSteps]);

  const selectedNode: SkillNodeSpec = useMemo(
    () =>
      allSkillNodes.find((item) => item.id === selectedId) ?? allSkillNodes[0]!,
    [selectedId],
  );

  const completedCount = allSkillNodes.filter((n) =>
    completedSet.has(n.id),
  ).length;
  const progressPct = Math.round((completedCount / allSkillNodes.length) * 100);

  useStaggerEntrance(treeRef, '.skill-node-row', branchFilter);

  function saveSteps(next: string[]) {
    setDoneSteps(next);
    try {
      writeCompletedSkillSteps(next);
    } catch {
      notify(t.common.sessionOnlyStorage, true);
    }
  }

  function toggleStep(node: SkillNodeSpec, idx: number) {
    const stepKey = skillCheckpointStorageKey(node, idx);
    const marking = !doneStepsSet.has(stepKey);
    const next = marking
      ? [...new Set([...doneSteps, stepKey])]
      : doneSteps.filter((entry) => entry !== stepKey);
    saveSteps(next);
    if (marking) {
      const nextSet = new Set(next);
      const allStepsChecked = node.checkpoints.every((_, i) =>
        nextSet.has(skillCheckpointStorageKey(node, i)),
      );
      if (allStepsChecked && !completedSet.has(node.id)) {
        playStudioSound('success');
      }
    }
  }

  async function toggleComplete(node: SkillNodeSpec) {
    const marking = !completedSet.has(node.id);
    let next: string[];
    try {
      next = await toggleRoadmapSkillCompletion(node, marking);
      setCompleted(next);
    } catch {
      next = marking
        ? [...new Set([...completed, node.id])]
        : completed.filter((id) => id !== node.id);
      setCompleted(next);
      notify(t.common.sessionOnlyStorage, true);
    }

    if (marking) {
      const nextSet = new Set(next);
      const branchPeers =
        node.branch === 'trunk'
          ? skillTrunkNodes
          : skillBranchNodes[node.branch];
      const finishedBranch = branchPeers.every((item) => nextSet.has(item.id));
      animateCourseCelebration(completeBtnRef.current, finishedBranch);
      if (finishedBranch) {
        playStudioSound('complete');
        notify(
          formatMessage(st.branchCompletedToast, {
            branch: st.branchNames[node.branch],
          }),
        );
      } else {
        playStudioSound('success');
      }
    }
  }

  async function resetAll() {
    setConfirmReset(false);
    try {
      await resetRoadmapProgress();
    } catch {
      notify(t.common.sessionOnlyStorage, true);
    }
    setCompleted([]);
    setDoneSteps([]);
    setSelectedId('preparo');
    setPlayingVideoKey(null);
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
      onSelect: () => {
        setBranchFilter('all');
        setSelectedId(skillTrunkNodes[0]!.id);
      },
    },
    ...skillBranchOrder.map((branch) => ({
      id: branch,
      label: st.branchNames[branch],
      pressed: branchFilter === branch,
      onSelect: () => {
        setBranchFilter(branch);
        const first =
          branch === 'trunk' ? skillTrunkNodes[0] : skillBranchNodes[branch][0];
        if (first) setSelectedId(first.id);
      },
    })),
  ];

  const selectedMeta =
    st.nodes[selectedNode.id as keyof typeof st.nodes] ?? st.nodes.preparo;
  const selectedDone = completedSet.has(selectedNode.id);
  const toolTarget = selectedNode.toolTarget;
  const toolLabel = toolTarget ? st.toolNames[toolTarget] : undefined;

  return (
    <div className="skill-tree-workspace">
      <section className="tool-surface skill-tree-overview">
        <div className="skill-overview-top">
          <div className="skill-overview-copy">
            <h2>{st.progressHeading}</h2>
            <span className="muted">
              {formatMessage(st.progressLabel, {
                done: completedCount,
                total: allSkillNodes.length,
              })}
            </span>
          </div>
          {(completedCount > 0 || doneSteps.length > 0) && (
            <button
              type="button"
              className="tool-secondary tool-compact"
              onClick={() => setConfirmReset(true)}
            >
              <RotateCcw size={14} aria-hidden="true" />
              {st.resetProgress}
            </button>
          )}
        </div>
        <div
          className="skill-tree-progress-track"
          role="progressbar"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={st.progressHeading}
        >
          <motion.span
            className="skill-tree-progress-fill"
            initial={false}
            animate={{ width: `${progressPct}%` }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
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

      <div className="skill-tree-split">
        <div ref={treeRef} className="tool-surface skill-tree-diagram">
          {showTrunk && (
            <section aria-labelledby="skill-trunk-title">
              <div className="skill-tree-band-head">
                <h3 id="skill-trunk-title">{st.trunkHeading}</h3>
                <p className="muted">{st.trunkSubtitle}</p>
              </div>
              <ol className="skill-spine-list">
                {skillTrunkNodes.map((node, idx) => {
                  const copy = st.nodes[node.id as keyof typeof st.nodes];
                  const isDone = completedSet.has(node.id);
                  const isUnlocked = isSkillUnlocked(node, completedSet);
                  const isSelected = selectedNode.id === node.id;
                  const stepCount = node.checkpoints.filter((_, i) =>
                    doneStepsSet.has(skillCheckpointStorageKey(node, i)),
                  ).length;
                  return (
                    <li key={node.id} className="skill-node-row">
                      <SkillSpineNode
                        node={node}
                        stepNum={String(idx + 1).padStart(2, '0')}
                        title={copy.title}
                        stepFraction={stepCount / node.checkpoints.length}
                        isDone={isDone}
                        isNext={isUnlocked && !isDone}
                        isSelected={isSelected}
                        onSelect={() => setSelectedId(node.id)}
                      />
                    </li>
                  );
                })}
              </ol>
            </section>
          )}

          {visibleBranches.length > 0 && (
            <section aria-labelledby="skill-branches-title">
              <div className="skill-tree-band-head">
                <h3 id="skill-branches-title">{st.branchesHeading}</h3>
              </div>
              <div className="skill-branches-stack">
                {visibleBranches.map((branch, bIdx) => {
                  const nodes = skillBranchNodes[branch];
                  const branchAccent = nodes[0]?.accent ?? '#ff6b4a';
                  return (
                    <div
                      key={branch}
                      className="skill-branch-block"
                      style={{ ['--branch-accent' as string]: branchAccent }}
                    >
                      <h4 className="skill-branch-title">
                        {st.branchNames[branch]}
                      </h4>
                      <ol className="skill-spine-list">
                        {nodes.map((node, nIdx) => {
                          const copy =
                            st.nodes[node.id as keyof typeof st.nodes];
                          const isDone = completedSet.has(node.id);
                          const isUnlocked = isSkillUnlocked(
                            node,
                            completedSet,
                          );
                          const isSelected = selectedNode.id === node.id;
                          const globalIndex = 4 + bIdx * 3 + nIdx + 1;
                          const stepCount = node.checkpoints.filter((_, i) =>
                            doneStepsSet.has(
                              skillCheckpointStorageKey(node, i),
                            ),
                          ).length;
                          return (
                            <li key={node.id} className="skill-node-row">
                              <SkillSpineNode
                                node={node}
                                stepNum={String(globalIndex).padStart(2, '0')}
                                title={copy.title}
                                stepFraction={
                                  stepCount / node.checkpoints.length
                                }
                                isDone={isDone}
                                isNext={isUnlocked && !isDone}
                                isSelected={isSelected}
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

        <motion.section
          key={selectedNode.id}
          initial={{ y: 8 }}
          animate={{ y: 0 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="tool-surface skill-tree-inspector"
          aria-live="polite"
          style={{ ['--inspector-accent' as string]: selectedNode.accent }}
        >
          <div className="skill-inspector-head">
            <div className="skill-inspector-heading">
              <span className="skill-eyebrow">
                {st.branchNames[selectedNode.branch]} · {selectedMeta.badge}
              </span>
              <h2>{selectedMeta.title}</h2>
              <p className="skill-inspector-summary">{selectedMeta.summary}</p>
            </div>
            <button
              ref={completeBtnRef}
              type="button"
              className={selectedDone ? 'tool-secondary' : 'tool-primary'}
              onClick={() => toggleComplete(selectedNode)}
            >
              <Check size={16} aria-hidden="true" />
              {selectedDone ? st.completedAction : st.completeAction}
            </button>
          </div>

          <div className="skill-video-box">
            <div className="academy-video skill-video-player">
              {playingVideoKey ===
              `${selectedNode.id}:${selectedNode.video.id}` ? (
                <iframe
                  title={selectedNode.video.title}
                  src={youtubeEmbedUrl(selectedNode.video.id)}
                  allow="autoplay; encrypted-media; picture-in-picture"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    setPlayingVideoKey(
                      `${selectedNode.id}:${selectedNode.video.id}`,
                    )
                  }
                >
                  <VideoCover id={selectedNode.video.id} />
                  <span className="academy-play-icon">
                    <Play size={22} aria-hidden="true" />
                  </span>
                  <strong>{selectedNode.video.title}</strong>
                </button>
              )}
            </div>
            <div className="skill-video-meta">
              <span>
                {selectedNode.video.creator} ·{' '}
                {t.academyExtra.videoLangs[selectedNode.video.language]}
              </span>
              <a
                className="academy-video-link"
                href={youtubeWatchUrl(selectedNode.video.id)}
                target="_blank"
                rel="noreferrer"
              >
                {t.academyExtra.watchYoutube}{' '}
                <ArrowUpRight size={14} aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="skill-checklist-box">
            <strong className="skill-section-label">{st.drillLabel}</strong>
            <ul className="skill-checklist">
              {selectedNode.checkpoints.map((stepText, idx) => {
                const stepId = selectedNode.checkpointIds[idx] ?? String(idx);
                const stepKey = skillCheckpointStorageKey(selectedNode, idx);
                const checked = doneStepsSet.has(stepKey);
                return (
                  <li key={stepId}>
                    <label
                      className={`skill-check-item ${checked ? 'is-checked' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleStep(selectedNode, idx)}
                      />
                      <span>{stepText}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>

          {selectedNode.colors && selectedNode.colors.length > 0 && (
            <div className="skill-palette-row">
              <span className="skill-section-label">
                {t.academyExtra.searchPaintAria}
              </span>
              <div className="skill-palette-dots">
                {selectedNode.colors.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className="skill-color-dot"
                    aria-label={`${t.academyExtra.searchPaintAria}: ${hex}`}
                    onClick={() => onFindColor?.(hex)}
                  >
                    <span
                      className="skill-color-swatch"
                      style={{ background: hex }}
                      aria-hidden="true"
                    />
                    <small>{hex.toUpperCase()}</small>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="skill-inspector-actions pg-actions pg-actions--pair">
            <button
              type="button"
              className="tool-primary"
              onClick={() => onOpenPath(selectedNode.lessonPath)}
            >
              <GraduationCap size={16} aria-hidden="true" />
              {st.openLesson}
            </button>
            {toolTarget && toolLabel && (
              <button
                type="button"
                className="tool-secondary"
                onClick={() => onOpenTool(toolTarget)}
              >
                <Wrench size={15} aria-hidden="true" />
                {formatMessage(st.openTool, { tool: toolLabel })}
              </button>
            )}
          </div>
          {selectedNode.pdf && (
            <a
              className="skill-pdf-card"
              href={selectedNode.pdf.url}
              target="_blank"
              rel="noreferrer"
            >
              <FileText size={18} aria-hidden="true" />
              <span>
                <strong>{selectedNode.pdf.title}</strong>
                <small>PDF</small>
              </span>
              <ArrowUpRight size={15} aria-hidden="true" />
            </a>
          )}
        </motion.section>
      </div>
      {confirmReset && (
        <div
          className="skill-reset-confirm pg-panel"
          role="alertdialog"
          aria-label={st.resetProgress}
        >
          <p>
            {st.resetProgress}: {completedCount}/{allSkillNodes.length}
          </p>
          <div className="pg-actions pg-actions--pair">
            <button
              type="button"
              className="tool-secondary"
              onClick={() => setConfirmReset(false)}
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              className="tool-danger"
              onClick={() => void resetAll()}
            >
              {st.resetProgress}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function SkillSpineNode({
  node,
  stepNum,
  title,
  stepFraction,
  isDone,
  isNext,
  isSelected,
  onSelect,
}: {
  node: SkillNodeSpec;
  stepNum: string;
  title: string;
  stepFraction: number;
  isDone: boolean;
  isNext: boolean;
  isSelected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className={`skill-spine-btn ${isSelected ? 'is-selected' : ''} ${
        isDone ? 'is-done' : isNext ? 'is-next' : 'is-pending'
      }`}
      style={{ ['--node-accent' as string]: node.accent }}
      aria-current={isSelected ? 'step' : undefined}
      onClick={onSelect}
    >
      <span className="skill-spine-orb" aria-hidden="true">
        {isDone ? <Check size={14} strokeWidth={2.6} /> : stepNum}
      </span>
      <span className="skill-spine-body">
        <strong>{title}</strong>
        <span className="skill-spine-hairline" aria-hidden="true">
          <span
            style={{
              width: `${isDone ? 100 : Math.round(stepFraction * 100)}%`,
            }}
          />
        </span>
      </span>
    </button>
  );
}
