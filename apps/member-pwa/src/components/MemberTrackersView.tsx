'use client';

import React, { useState } from 'react';
import {
  Activity,
  Droplets,
  Dumbbell,
  Flame,
  Footprints,
  HeartPulse,
  Moon,
  Ruler,
  Scale,
  Smile,
  Utensils,
} from 'lucide-react';
import { TrackerMetricCard } from '@gym/ui';
import { INITIAL_TRACKERS, type MemberCopy, type TrackerSeed } from '../data/member-preview-data';

function getTrackerIcon(id: string): React.ReactNode {
  switch (id) {
    case 'water':
      return <Droplets className="h-4 w-4" />;
    case 'sleep':
      return <Moon className="h-4 w-4" />;
    case 'weight':
    case 'body_fat':
      return <Scale className="h-4 w-4" />;
    case 'calories':
      return <Flame className="h-4 w-4" />;
    case 'protein':
    case 'carbs':
    case 'fats':
      return <Utensils className="h-4 w-4" />;
    case 'steps':
      return <Footprints className="h-4 w-4" />;
    case 'active_min':
      return <Activity className="h-4 w-4" />;
    case 'volume':
      return <Dumbbell className="h-4 w-4" />;
    case 'rhr':
      return <HeartPulse className="h-4 w-4" />;
    case 'chest':
    case 'waist':
    case 'arms':
      return <Ruler className="h-4 w-4" />;
    default:
      return <Smile className="h-4 w-4" />;
  }
}

export function MemberTrackersView({ copy }: { copy: MemberCopy }) {
  const [trackers, setTrackers] = useState<TrackerSeed[]>(INITIAL_TRACKERS);

  function handleIncrement(id: string) {
    setTrackers((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const nextVal = Math.max(0, Math.round((item.value + item.step) * 100) / 100);
        return { ...item, value: nextVal };
      }),
    );
  }

  return (
    <div className="space-y-4">
      <header className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
        <h2 className="text-base font-bold text-[var(--text-primary)]">{copy.trackersTitle}</h2>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{copy.trackersSubtitle}</p>
      </header>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {trackers.map((t) => {
          const pct = t.target > 0 ? Math.min(100, (t.value / t.target) * 100) : 0;
          return (
            <TrackerMetricCard
              key={t.id}
              icon={getTrackerIcon(t.id)}
              title={t.title}
              valueLabel={`${t.value} ${t.unit}`}
              targetLabel={`Target: ${t.target} ${t.unit}`}
              percent={pct}
              onIncrement={() => handleIncrement(t.id)}
            />
          );
        })}
      </div>
    </div>
  );
}
