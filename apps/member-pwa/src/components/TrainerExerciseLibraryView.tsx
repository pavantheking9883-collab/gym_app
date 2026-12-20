'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, CheckCircle2, Copy, Film, Plus, Search, Upload } from 'lucide-react';
import { GymApiClient } from '@gym/api-client';
import { getDictionary } from '@gym/localization';
import type {
  ExerciseDetailDto,
  ExerciseDifficulty,
  ExerciseLifecycleStatus,
  ExerciseSummaryDto,
  WorkoutMode,
} from '@gym/types';
import { PortraitExerciseMediaPlayer, SurfaceCard } from '@gym/ui';
import { useAuthSession } from './AuthSessionProvider';

interface ExerciseFormState {
  name: string;
  description: string;
  mode: WorkoutMode;
  primaryMuscleGroup: string;
  secondaryMuscleGroups: string;
  equipment: string;
  difficulty: ExerciseDifficulty;
  instructions: string;
  postureGuidance: string;
  commonMistakes: string;
  safetyInstructions: string;
}

const EMPTY_FORM: ExerciseFormState = {
  name: '',
  description: '',
  mode: 'STRENGTH',
  primaryMuscleGroup: '',
  secondaryMuscleGroups: '',
  equipment: '',
  difficulty: 'BEGINNER',
  instructions: '',
  postureGuidance: '',
  commonMistakes: '',
  safetyInstructions: '',
};

const splitComma = (val: string): string[] =>
  val
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const splitLines = (val: string): string[] =>
  val
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);

export function TrainerExerciseLibraryView() {
  const { apiBaseUrl, locale, session } = useAuthSession();
  const apiClient = useMemo(
    () =>
      new GymApiClient({
        baseUrl: apiBaseUrl,
        getLocale: () => locale,
        getAccessToken: () => session.accessToken,
      }),
    [apiBaseUrl, locale, session.accessToken],
  );
  const dict = getDictionary(locale);
  const t = dict.exerciseLibrary;

  const canAssign = session.permissions.includes('workout:assign');

  const [items, setItems] = useState<ExerciseSummaryDto[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loadingList, setLoadingList] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [modeFilter, setModeFilter] = useState<WorkoutMode | ''>('');
  const [difficultyFilter, setDifficultyFilter] = useState<ExerciseDifficulty | ''>('');
  const [statusFilter, setStatusFilter] = useState<ExerciseLifecycleStatus | ''>('');

  const [selected, setSelected] = useState<ExerciseDetailDto | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [loadingVideo, setLoadingVideo] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [form, setForm] = useState<ExerciseFormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);

  const loadExercises = useCallback(async () => {
    if (!session.accessToken) return;
    setLoadingList(true);
    setErrorMessage(null);
    try {
      const res = await apiClient.listExercises({
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(modeFilter ? { mode: modeFilter } : {}),
        ...(difficultyFilter ? { difficulty: difficultyFilter } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        page,
        pageSize: 12,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load exercises');
    } finally {
      setLoadingList(false);
    }
  }, [apiClient, difficultyFilter, modeFilter, page, search, session.accessToken, statusFilter]);

  useEffect(() => {
    void loadExercises();
  }, [loadExercises]);

  const loadDetail = useCallback(
    async (id: string) => {
      setErrorMessage(null);
      setVideoUrl(null);
      setVideoError(null);
      try {
        const detail = await apiClient.getExercise(id);
        setSelected(detail);
        const playable = detail.media.find((m) =>
          canAssign ? m.status !== 'ARCHIVED' : m.status === 'READY',
        );
        if (playable) {
          setLoadingVideo(true);
          try {
            const dl = await apiClient.getExerciseVideoUrl(detail.id, playable.id);
            setVideoUrl(dl.downloadUrl);
          } catch (vErr) {
            setVideoError(vErr instanceof Error ? vErr.message : 'Unable to load video');
          } finally {
            setLoadingVideo(false);
          }
        }
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Failed to load exercise details');
      }
    },
    [apiClient, canAssign],
  );

  const startCreate = () => {
    setForm(EMPTY_FORM);
    setEditingDraftId(null);
    setShowCreateForm(true);
    setSelected(null);
    setSuccessMessage(null);
  };

  const startEditDraft = (detail: ExerciseDetailDto) => {
    setForm({
      name: detail.name,
      description: detail.description ?? '',
      mode: detail.mode,
      primaryMuscleGroup: detail.primaryMuscleGroup,
      secondaryMuscleGroups: detail.secondaryMuscleGroups.join(', '),
      equipment: detail.equipment.join(', '),
      difficulty: detail.difficulty,
      instructions: detail.instructions.join('\n'),
      postureGuidance: detail.postureGuidance ?? '',
      commonMistakes: detail.commonMistakes.join('\n'),
      safetyInstructions: detail.safetyInstructions ?? '',
    });
    setEditingDraftId(detail.id);
    setShowCreateForm(true);
    setSuccessMessage(null);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        mode: form.mode,
        primaryMuscleGroup: form.primaryMuscleGroup.trim(),
        secondaryMuscleGroups: splitComma(form.secondaryMuscleGroups),
        equipment: splitComma(form.equipment),
        difficulty: form.difficulty,
        instructions: splitLines(form.instructions),
        postureGuidance: form.postureGuidance.trim() || null,
        commonMistakes: splitLines(form.commonMistakes),
        safetyInstructions: form.safetyInstructions.trim() || null,
      };
      const saved = editingDraftId
        ? await apiClient.updateDraftExercise(editingDraftId, payload)
        : await apiClient.createExercise({ ...payload, alternativeExerciseIds: [] });

      setShowCreateForm(false);
      setEditingDraftId(null);
      setSuccessMessage('Draft exercise saved.');
      await loadExercises();
      await loadDetail(saved.id);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save draft exercise');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePublish = async (id: string) => {
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      await apiClient.publishExercise(id);
      setSuccessMessage('Exercise published.');
      await loadExercises();
      await loadDetail(id);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to publish exercise');
    }
  };

  const handleArchive = async (id: string) => {
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      await apiClient.archiveExercise(id);
      setSuccessMessage('Exercise archived.');
      await loadExercises();
      await loadDetail(id);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to archive exercise');
    }
  };

  const handleClone = async (id: string) => {
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const cloned = await apiClient.cloneExercise(id);
      setSuccessMessage('Cloned to a new draft exercise.');
      await loadExercises();
      await loadDetail(cloned.id);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to clone exercise');
    }
  };

  const handleVideoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selected) return;
    setUploadingVideo(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const issued = await apiClient.createExerciseVideoUploadUrl(selected.id, {
        filename: file.name,
        mimeType: 'video/mp4',
        sizeBytes: file.size,
      });
      const putRes = await fetch(issued.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'video/mp4' },
        body: file,
      });
      if (!putRes.ok) {
        throw new Error(`Storage upload failed (${putRes.status})`);
      }
      await apiClient.confirmExerciseVideoUpload(selected.id, issued.mediaId);
      setSuccessMessage('9:16 exercise video verified and ready.');
      await loadExercises();
      await loadDetail(selected.id);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Video upload failed');
    } finally {
      setUploadingVideo(false);
      e.target.value = '';
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / 12));

  return (
    <div className="space-y-4">
      <SurfaceCard title={t.title} subtitle={t.trainerSubtitle}>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[var(--text-secondary)]" />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder={t.searchPlaceholder}
                className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] py-2 pr-3 pl-9 text-xs text-[var(--text-primary)]"
              />
            </div>

            {canAssign ? (
              <button
                type="button"
                onClick={startCreate}
                className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-3.5 py-2 text-xs font-bold text-black"
              >
                <Plus className="h-4 w-4" />
                <span>{t.createDraftBtn}</span>
              </button>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <select
              value={modeFilter}
              onChange={(e) => {
                setModeFilter(e.target.value as WorkoutMode | '');
                setPage(1);
              }}
              className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)]"
            >
              <option value="">{t.allModes}</option>
              <option value="STRENGTH">{t.strengthMode}</option>
              <option value="RECOVERY">{t.recoveryMode}</option>
            </select>

            <select
              value={difficultyFilter}
              onChange={(e) => {
                setDifficultyFilter(e.target.value as ExerciseDifficulty | '');
                setPage(1);
              }}
              className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)]"
            >
              <option value="">{t.allDifficulties}</option>
              <option value="BEGINNER">BEGINNER</option>
              <option value="INTERMEDIATE">INTERMEDIATE</option>
              <option value="ADVANCED">ADVANCED</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as ExerciseLifecycleStatus | '');
                setPage(1);
              }}
              className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)]"
            >
              <option value="">{t.allStatuses}</option>
              <option value="DRAFT">DRAFT</option>
              <option value="PUBLISHED">PUBLISHED</option>
              <option value="ARCHIVED">ARCHIVED</option>
            </select>
          </div>

          {errorMessage ? (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-300">
              {errorMessage}
            </p>
          ) : null}
          {successMessage ? (
            <p className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-2.5 text-xs text-emerald-300">
              {successMessage}
            </p>
          ) : null}
        </div>
      </SurfaceCard>

      {showCreateForm ? (
        <SurfaceCard title={editingDraftId ? t.editDraftBtn : t.createDraftBtn}>
          <form onSubmit={(e) => void handleSaveForm(e)} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="font-semibold text-[var(--text-secondary)]">{t.nameLabel}</span>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[var(--text-primary)]"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[var(--text-secondary)]">
                  {t.primaryMuscleLabel}
                </span>
                <input
                  required
                  value={form.primaryMuscleGroup}
                  onChange={(e) => setForm({ ...form, primaryMuscleGroup: e.target.value })}
                  className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[var(--text-primary)]"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[var(--text-secondary)]">{t.modeLabel}</span>
                <select
                  value={form.mode}
                  onChange={(e) => setForm({ ...form, mode: e.target.value as WorkoutMode })}
                  className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[var(--text-primary)]"
                >
                  <option value="STRENGTH">{t.strengthMode}</option>
                  <option value="RECOVERY">{t.recoveryMode}</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[var(--text-secondary)]">
                  {t.difficultyLabel}
                </span>
                <select
                  value={form.difficulty}
                  onChange={(e) =>
                    setForm({ ...form, difficulty: e.target.value as ExerciseDifficulty })
                  }
                  className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[var(--text-primary)]"
                >
                  <option value="BEGINNER">BEGINNER</option>
                  <option value="INTERMEDIATE">INTERMEDIATE</option>
                  <option value="ADVANCED">ADVANCED</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="font-semibold text-[var(--text-secondary)]">
                {t.descriptionLabel}
              </span>
              <textarea
                rows={2}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[var(--text-primary)]"
              />
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="font-semibold text-[var(--text-secondary)]">
                  {t.secondaryMusclesLabel}
                </span>
                <input
                  value={form.secondaryMuscleGroups}
                  onChange={(e) => setForm({ ...form, secondaryMuscleGroups: e.target.value })}
                  className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[var(--text-primary)]"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[var(--text-secondary)]">
                  {t.equipmentLabel}
                </span>
                <input
                  value={form.equipment}
                  onChange={(e) => setForm({ ...form, equipment: e.target.value })}
                  className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[var(--text-primary)]"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="font-semibold text-[var(--text-secondary)]">
                {t.instructionsLabel}
              </span>
              <textarea
                required
                rows={3}
                value={form.instructions}
                onChange={(e) => setForm({ ...form, instructions: e.target.value })}
                className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[var(--text-primary)]"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-semibold text-[var(--text-secondary)]">{t.postureLabel}</span>
              <textarea
                rows={2}
                value={form.postureGuidance}
                onChange={(e) => setForm({ ...form, postureGuidance: e.target.value })}
                className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[var(--text-primary)]"
              />
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="font-semibold text-[var(--text-secondary)]">
                  {t.mistakesLabel}
                </span>
                <textarea
                  rows={2}
                  value={form.commonMistakes}
                  onChange={(e) => setForm({ ...form, commonMistakes: e.target.value })}
                  className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[var(--text-primary)]"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[var(--text-secondary)]">{t.safetyLabel}</span>
                <textarea
                  rows={2}
                  value={form.safetyInstructions}
                  onChange={(e) => setForm({ ...form, safetyInstructions: e.target.value })}
                  className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[var(--text-primary)]"
                />
              </label>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={submitting}
                className="rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-4 py-2 font-bold text-black disabled:opacity-50"
              >
                {t.saveDraftBtn}
              </button>
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="rounded-[var(--radius-md)] border border-[var(--border-default)] px-4 py-2 font-semibold text-[var(--text-secondary)]"
              >
                Cancel
              </button>
            </div>
          </form>
        </SurfaceCard>
      ) : null}

      {selected ? (
        <SurfaceCard
          title={selected.name}
          subtitle={`${selected.mode} · ${selected.difficulty} · ${selected.status}`}
        >
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-3 text-xs">
              {selected.status !== 'DRAFT' ? (
                <p className="rounded-lg border border-amber-400/30 bg-amber-400/10 p-2.5 text-amber-200">
                  {t.immutableNotice}
                </p>
              ) : null}

              {selected.description ? (
                <p className="text-[var(--text-secondary)]">{selected.description}</p>
              ) : null}

              <div>
                <p className="font-bold text-[var(--text-primary)]">{t.primaryMuscleLabel}</p>
                <p className="text-[var(--text-secondary)]">{selected.primaryMuscleGroup}</p>
              </div>

              {selected.instructions.length > 0 ? (
                <div>
                  <p className="font-bold text-[var(--text-primary)]">{t.instructionsLabel}</p>
                  <ol className="list-decimal space-y-1 pl-4 text-[var(--text-secondary)]">
                    {selected.instructions.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ol>
                </div>
              ) : null}

              {selected.postureGuidance ? (
                <div>
                  <p className="font-bold text-[var(--text-primary)]">{t.postureLabel}</p>
                  <p className="text-[var(--text-secondary)]">{selected.postureGuidance}</p>
                </div>
              ) : null}

              {selected.safetyInstructions ? (
                <div>
                  <p className="font-bold text-[var(--text-primary)]">{t.safetyLabel}</p>
                  <p className="text-[var(--text-secondary)]">{selected.safetyInstructions}</p>
                </div>
              ) : null}

              {canAssign ? (
                <div className="flex flex-wrap gap-2 pt-2">
                  {selected.status === 'DRAFT' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => startEditDraft(selected)}
                        className="rounded-[var(--radius-md)] border border-[var(--border-default)] px-3 py-1.5 font-semibold"
                      >
                        {t.editDraftBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePublish(selected.id)}
                        className="inline-flex items-center gap-1 rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-3 py-1.5 font-bold text-black"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{t.publishBtn}</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleClone(selected.id)}
                      className="inline-flex items-center gap-1 rounded-[var(--radius-md)] bg-[var(--brand-primary)] px-3 py-1.5 font-bold text-black"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>{t.cloneBtn}</span>
                    </button>
                  )}

                  {selected.status !== 'ARCHIVED' ? (
                    <button
                      type="button"
                      onClick={() => void handleArchive(selected.id)}
                      className="inline-flex items-center gap-1 rounded-[var(--radius-md)] border border-rose-500/40 px-3 py-1.5 font-semibold text-rose-300"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      <span>{t.archiveBtn}</span>
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="space-y-3">
              <PortraitExerciseMediaPlayer
                src={videoUrl}
                title={selected.name}
                loading={loadingVideo}
                errorMessage={videoError}
                emptyLabel={t.noVideoLabel}
              />

              {canAssign && selected.status === 'DRAFT' ? (
                <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3 text-xs">
                  <p className="font-bold text-[var(--text-primary)]">{t.uploadVideoTitle}</p>
                  <p className="mt-0.5 text-[var(--text-secondary)]">{t.uploadVideoHint}</p>
                  <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-default)] px-3 py-1.5 font-semibold text-[var(--brand-primary)]">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{uploadingVideo ? 'Uploading...' : t.uploadVideoBtn}</span>
                    <input
                      type="file"
                      accept="video/mp4,.mp4"
                      disabled={uploadingVideo}
                      onChange={(e) => void handleVideoUpload(e)}
                      className="sr-only"
                    />
                  </label>
                </div>
              ) : null}
            </div>
          </div>
        </SurfaceCard>
      ) : null}

      <SurfaceCard title={`${t.title} (${total})`}>
        {loadingList ? (
          <p className="text-xs text-[var(--text-secondary)]">{t.loadingExercises}</p>
        ) : items.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">{t.emptyExercises}</p>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void loadDetail(item.id)}
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3 text-left transition hover:border-[var(--brand-primary)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-bold text-[var(--text-primary)]">{item.name}</p>
                    <span className="rounded-full border border-[var(--border-default)] px-2 py-0.5 text-[10px] font-semibold text-[var(--brand-primary)]">
                      {item.status}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                    {item.primaryMuscleGroup} · {item.mode} · {item.difficulty}
                  </p>
                  {item.hasReadyVideo ? (
                    <p className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
                      <Film className="h-3 w-3" />
                      <span>9:16 Video Ready</span>
                    </p>
                  ) : null}
                </button>
              ))}
            </div>

            {totalPages > 1 ? (
              <div className="flex items-center justify-between pt-2 text-xs">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded border border-[var(--border-default)] px-3 py-1 disabled:opacity-40"
                >
                  Prev
                </button>
                <span className="text-[var(--text-secondary)]">
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded border border-[var(--border-default)] px-3 py-1 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            ) : null}
          </div>
        )}
      </SurfaceCard>
    </div>
  );
}
