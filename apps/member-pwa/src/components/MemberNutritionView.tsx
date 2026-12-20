'use client';

import React from 'react';
import Link from 'next/link';
import { Utensils } from 'lucide-react';
import { SurfaceCard } from '@gym/ui';
import type { MemberCopy } from '../data/member-preview-data';

export function MemberNutritionView({ copy }: { copy: MemberCopy }) {
  return (
    <div className="space-y-4">
      <SurfaceCard title={copy.nutritionTitle} subtitle={copy.notYetAvailable}>
        <div className="space-y-3 text-xs text-[var(--text-secondary)]">
          <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] p-3">
            <Utensils className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
            <div className="space-y-1">
              <p className="font-bold text-[var(--text-primary)]">{copy.notYetAvailable}</p>
              <p>{copy.nutritionUnavailableDesc}</p>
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
