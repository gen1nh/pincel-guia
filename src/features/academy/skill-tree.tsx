import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowUpRight, Check, ChevronRight, Play, X } from 'lucide-react';
import {
  allSkillNodes,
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

// Títulos e ramos como estão desenhados no Figma fechado da trilha.
const figmaNodeTitles: Record<string, string> = {
  preparo: 'Preparo e primer',
  'pincel-diluicao': 'Controle e diluição',
  'camadas-wash': 'Base e lavagens',
  'luz-arestas': 'Luz nas arestas',
  'cel-blocos': 'Blocos de cor',
  'cel-cinco-tons': 'Contraste em cinco tons',
  'cel-lineart': 'Linhas de contorno',
  'nmm-zenital': 'Mapa zenital',
  'nmm-glaze': 'Transições suaves',
  'nmm-aco-ouro': 'Aço e ouro sem tinta metálica',
  'grim-oleos': 'Óleos e sujeira',
  'grim-desgaste': 'Desgaste e ferrugem',
  'grim-osl': 'Luz localizada',
  'aero-pressao': 'Pressão e diluição',
  'aero-zenital': 'Zenital com aerógrafo',
  'aero-verniz': 'Verniz e acabamento',
};
const figmaBranchTitles: Record<SkillBranchId, string> = {
  trunk: 'Fundamentos',
  cel: 'Cel shading e anime',
  nmm: 'Realismo e NMM',
  grimdark: 'Grimdark e efeitos',
  airbrush: 'Aerógrafo e acabamento',
};

export function SkillTree({
  onOpenPath,
  onOpenTool,
  onFindColor,
  onBack,
}: {
  onOpenPath: (path: string) => void;
  onOpenTool: (tool: SkillToolTarget) => void;
  onFindColor?: (hex: string) => void;
  onBack: () => void;
}) {
  const { t } = useStudioPreferences();
  const st = t.skillTree;
  const notify = useStudioNotice();
  const [completed, setCompleted] = useState<string[]>(readCompletedSkillIds);
  const [doneSteps, setDoneSteps] = useState<string[]>(readCompletedSkillSteps);
  const [inspectorOpen, setInspectorOpen] = useState(false);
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

  useStaggerEntrance(treeRef, '.skill-node-row', 'trilha');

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
  const featuredNode =
    allSkillNodes.find((node) => !completedSet.has(node.id)) ??
    allSkillNodes[allSkillNodes.length - 1]!;
  const featuredTitle =
    figmaNodeTitles[featuredNode.id] ??
    st.nodes[featuredNode.id as keyof typeof st.nodes].title;

  function openNode(id: string) {
    setSelectedId(id);
    setInspectorOpen(true);
    requestAnimationFrame(() =>
      document
        .getElementById('skill-inspector')
        ?.scrollIntoView({ block: 'nearest' }),
    );
  }

  const selectedMeta =
    st.nodes[selectedNode.id as keyof typeof st.nodes] ?? st.nodes.preparo;
  const selectedDone = completedSet.has(selectedNode.id);
  const toolTarget = selectedNode.toolTarget;
  const toolLabel = toolTarget ? st.toolNames[toolTarget] : undefined;

  return (
    <div className="skill-tree-workspace" ref={treeRef}>
      <section className="skill-hero" aria-label={st.progressHeading}>
        <p className="skill-hero-progress">
          Seu progresso nas {allSkillNodes.length} etapas
          <span className="sr-only">
            {' '}
            ({completedCount} de {allSkillNodes.length} concluídas)
          </span>
        </p>
        <div
          className="skill-hero-segments"
          role="progressbar"
          aria-valuenow={completedCount}
          aria-valuemin={0}
          aria-valuemax={allSkillNodes.length}
          aria-label={formatMessage(st.progressLabel, {
            done: completedCount,
            total: allSkillNodes.length,
          })}
        >
          {allSkillNodes.map((node) => (
            <span
              key={node.id}
              data-done={completedSet.has(node.id) ? 'true' : undefined}
            />
          ))}
        </div>
        <p className="skill-hero-kicker">
          Prática em destaque <span aria-hidden="true">/</span>{' '}
          {figmaBranchTitles[featuredNode.branch]}
        </p>
        <h2>{featuredTitle}</h2>
        <button
          type="button"
          className="skill-hero-action"
          onClick={() => openNode(featuredNode.id)}
        >
          Praticar {featuredTitle.toLowerCase()}
        </button>
      </section>

      <section aria-labelledby="skill-trunk-title">
        <h3 id="skill-trunk-title" className="skill-band-title">
          Fundamentos
        </h3>
        <ol className="skill-fundamentals">
          {skillTrunkNodes.map((node, index) => (
            <li key={node.id} className="skill-node-row">
              <SkillRow
                title={figmaNodeTitles[node.id] ?? node.id}
                index={index}
                isDone={completedSet.has(node.id)}
                isSelected={inspectorOpen && selectedNode.id === node.id}
                onSelect={() => openNode(node.id)}
              />
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="skill-branches-title">
        <h3 id="skill-branches-title" className="skill-band-title">
          Especializações
        </h3>
        <p className="skill-band-subtitle">
          Escolha uma técnica. Você pode mudar de caminho a qualquer momento.
        </p>
        <div className="skill-branches-grid">
          {branchColumns.map((branch) => (
            <section
              key={branch}
              className="skill-branch-panel"
              aria-label={figmaBranchTitles[branch]}
            >
              <h4>{figmaBranchTitles[branch]}</h4>
              <ol className="skill-spine-list">
                {skillBranchNodes[branch].map((node, index) => (
                  <li key={node.id} className="skill-node-row">
                    <SkillRow
                      title={figmaNodeTitles[node.id] ?? node.id}
                      index={index}
                      numbered
                      isDone={completedSet.has(node.id)}
                      isSelected={inspectorOpen && selectedNode.id === node.id}
                      onSelect={() => openNode(node.id)}
                    />
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      </section>

      {inspectorOpen && (
        <motion.section
          key={selectedNode.id}
          initial={{ y: 8 }}
          animate={{ y: 0 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          id="skill-inspector"
          className="skill-tree-inspector"
          aria-live="polite"
          style={{ ['--inspector-accent' as string]: selectedNode.accent }}
        >
          <div className="skill-inspector-heading">
            <div className="skill-inspector-title-row">
              <h2>{figmaNodeTitles[selectedNode.id] ?? selectedMeta.title}</h2>
              <button
                type="button"
                className="skill-inspector-close"
                aria-label="Fechar detalhe da etapa"
                onClick={() => setInspectorOpen(false)}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <span className="skill-eyebrow">{selectedMeta.badge}</span>
            <p className="skill-inspector-summary">{selectedMeta.summary}</p>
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
                    <Play size={24} aria-hidden="true" />
                  </span>
                  <span className="academy-video-button-label">
                    {t.academyExtra.watchVideo}
                  </span>
                </button>
              )}
            </div>
            <p className="skill-video-title">{selectedNode.video.title}</p>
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
            <div className="skill-palette-box">
              <span className="skill-section-label">Buscar estas cores</span>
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
                  </button>
                ))}
              </div>
              <p className="skill-palette-note">
                Toque numa cor para buscar tintas próximas dela.
              </p>
            </div>
          )}

          <div className="skill-inspector-actions">
            {toolTarget && toolLabel && (
              <button
                type="button"
                className="tool-secondary"
                onClick={() => onOpenTool(toolTarget)}
              >
                {formatMessage(st.openTool, { tool: toolLabel })}
              </button>
            )}
            <button
              ref={completeBtnRef}
              type="button"
              className="tool-secondary"
              aria-pressed={selectedDone}
              onClick={() => toggleComplete(selectedNode)}
            >
              {selectedDone ? st.completedAction : st.completeAction}
            </button>
            <button
              type="button"
              className="tool-primary"
              onClick={() => onOpenPath(selectedNode.lessonPath)}
            >
              {st.openLesson}
            </button>
          </div>
          {selectedNode.pdf && (
            <a
              className="skill-pdf-card"
              href={selectedNode.pdf.url}
              target="_blank"
              rel="noreferrer"
            >
              <span>
                <strong>{selectedNode.pdf.title}</strong>
                <small>PDF</small>
              </span>
              <span className="academy-resource-action" aria-hidden="true">
                Abrir PDF
              </span>
            </a>
          )}
        </motion.section>
      )}
      <div className="skill-footer-actions">
        <button type="button" className="tool-secondary" onClick={onBack}>
          Voltar à Academia
        </button>
        <button
          type="button"
          className="tool-secondary"
          onClick={() => setConfirmReset(true)}
        >
          Reiniciar progresso
        </button>
      </div>
      {confirmReset && (
        <div
          className="skill-reset-confirm"
          role="alertdialog"
          aria-label={st.resetProgress}
        >
          <p>
            {st.resetProgress}: {completedCount}/{allSkillNodes.length}
          </p>
          <div className="pg-actions">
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

function SkillRow({
  title,
  index,
  numbered = false,
  isDone,
  isSelected,
  onSelect,
}: {
  title: string;
  index: number;
  numbered?: boolean;
  isDone: boolean;
  isSelected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className={`skill-row ${isSelected ? 'is-selected' : ''} ${
        isDone ? 'is-done' : ''
      }`}
      aria-current={isSelected ? 'step' : undefined}
      onClick={onSelect}
    >
      <span className="skill-row-mark" aria-hidden="true">
        {isDone ? (
          <Check size={18} strokeWidth={2.6} />
        ) : numbered ? (
          String(index + 1).padStart(2, '0')
        ) : (
          String(index + 1).padStart(2, '0')
        )}
      </span>
      <span className="skill-row-title">{title}</span>
      {isDone && <span className="sr-only">, concluída</span>}
      <ChevronRight size={18} aria-hidden="true" />
    </button>
  );
}
