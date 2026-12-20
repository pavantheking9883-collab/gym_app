'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Dumbbell, Film, Search } from 'lucide-react';
import { GymApiClient } from '@gym/api-client';
import { getDictionary } from '@gym/localization';
import type {
  ExerciseDetailDto,
  ExerciseDifficulty,
  ExerciseSummaryDto,
  WorkoutMode,
} from '@gym/types';
import { PortraitExerciseMediaPlayer, SurfaceCard } from '@gym/ui';
import type { MemberCopy } from '../data/member-preview-data';
import { useAuthSession } from './AuthSessionProvider';

export function MemberWorkoutView({ copy }: { copy: MemberCopy }) {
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
  const t = getDictionary(locale).exerciseLibrary;

  const [items, setItems] = useState<ExerciseSummaryDto[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [modeFilter, setModeFilter] = useState<WorkoutMode | ''>('');
  const [difficultyFilter, setDifficultyFilter] = useState<ExerciseDifficulty | ''>('');

  const [selected, setSelected] = useState<ExerciseDetailDto | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [loadingVideo, setLoadingVideo] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);

  const loadLibrary = useCallback(async () => {
    if (!session.accessToken) return;
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await apiClient.listPublishedExercisesForMember({
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(modeFilter ? { mode: modeFilter } : {}),
        ...(difficultyFilter ? { difficulty: difficultyFilter } : {}),
        page,
        pageSize: 12,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load exercise library');
    } finally {
      setLoading(false);
    }
  }, [apiClient, difficultyFilter, modeFilter, page, search, session.accessToken]);

  useEffect(() => {
    void loadLibrary();
  }, [loadLibrary]);

  const openExercise = async (id: string) => {
    setErrorMessage(null);
    setVideoUrl(null);
    setVideoError(null);
    try {
      const detail = await apiClient.getPublishedExerciseForMember(id);
      setSelected(detail);
      const readyMedia = detail.media.find((m) => m.status === 'READY');
      if (readyMedia) {
        setLoadingVideo(true);
        try {
          const dl = await apiClient.getPublishedExerciseVideoUrlForMember(
            detail.id,
            readyMedia.id,
          );
          setVideoUrl(dl.downloadUrl);
        } catch (vErr) {
          setVideoError(vErr instanceof Error ? vErr.message : 'Unable to load video');
        } finally {
          setLoadingVideo(false);
        }
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load exercise details');
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / 12));

  return (
    <div className="space-y-4">
      <SurfaceCard title={t.title} subtitle={t.memberSubtitle}>
        <div className="space-y-3">
          <div className="relative">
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

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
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
          </div>

          {errorMessage ? (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-300">
              {errorMessage}
            </p>
          ) : null}
        </div>
      </SurfaceCard>

      {selected ? (
        <SurfaceCard title={selected.name} subtitle={`${selected.mode} · ${selected.difficulty}`}>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-3 text-xs">
              {selected.description ? (
                <p className="text-[var(--text-secondary)]">{selected.description}</p>
              ) : null}
              <div>
                <p className="font-bold text-[var(--text-primary)]">{t.primaryMuscleLabel}</p>
                <p className="text-[var(--text-secondary)]">
                  {selected.primaryMuscleGroup}
                  {selected.secondaryMuscleGroups.length > 0
                    ? ` (${selected.secondaryMuscleGroups.join(', ')})`
                    : ''}
                </p>
              </div>
              {selected.equipment.length > 0 ? (
                <div>
                  <p className="font-bold text-[var(--text-primary)]">{t.equipmentLabel}</p>
                  <p className="text-[var(--text-secondary)]">{selected.equipment.join(', ')}</p>
                </div>
              ) : null}
              {selected.instructions.length > 0 ? (
                <div>
                  <p className="font-bold text-[var(--text-primary)]">{t.instructionsLabel}</p>
                  <ol className="list-decimal space-y-1 pl-4 text-[var(--text-secondary)]">
                    {selected.instructions.map((step, idx) => (
                      <li key={idx}>{step}</li>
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
              {selected.commonMistakes.length > 0 ? (
                <div>
                  <p className="font-bold text-[var(--text-primary)]">{t.mistakesLabel}</p>
                  <ul className="list-disc space-y-1 pl-4 text-[var(--text-secondary)]">
                    {selected.commonMistakes.map((m, idx) => (
                      <li key={idx}>{m}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {selected.safetyInstructions ? (
                <div>
                  <p className="font-bold text-[var(--text-primary)]">{t.safetyLabel}</p>
                  <p className="text-[var(--text-secondary)]">{selected.safetyInstructions}</p>
                </div>
              ) : null}
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-[var(--radius-md)] border border-[var(--border-default)] px-3 py-1.5 font-semibold"
              >
                {t.backToList}
              </button>
            </div>

            <PortraitExerciseMediaPlayer
              src={videoUrl}
              title={selected.name}
              loading={loadingVideo}
              errorMessage={videoError}
              emptyLabel={t.noVideoLabel}
            />
          </div>
        </SurfaceCard>
      ) : null}

      <SurfaceCard title={`${t.title} (${total})`}>
        {loading ? (
          <p className="text-xs text-[var(--text-secondary)]">{t.loadingExercises}</p>
        ) : items.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">{t.emptyExercises}</p>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void openExercise(item.id)}
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3 text-left transition hover:border-[var(--brand-primary)]"
                >
                  <p className="font-bold text-[var(--text-primary)]">{item.name}</p>
                  <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                    {item.primaryMuscleGroup} · {item.mode} · {item.difficulty}
                  </p>
                  {item.hasReadyVideo ? (
                    <p className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
                      <Film className="h-3 w-3" />
                      <span>9:16 Video</span>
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

      <SurfaceCard title={copy.programsTitle} subtitle={copy.notYetAvailable}>
        <div className="space-y-3 text-xs text-[var(--text-secondary)]">
          <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3">
            <Dumbbell className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
            <div className="space-y-1">
              <p className="font-bold text-[var(--text-primary)]">{copy.notYetAvailable}</p>
              <p>{copy.workoutUnavailableDesc}</p>
            </div>
          </div>
          <Link
            href="/app/member"
            className="inline-block rounded-[var(--radius-md)] border border-[var(--border-default)] px-3.5 py-2 font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)]"
          >
            {copy.backToHome}
          </Link>
        </div>
      </SurfaceCard>
    </div>
  );
}
