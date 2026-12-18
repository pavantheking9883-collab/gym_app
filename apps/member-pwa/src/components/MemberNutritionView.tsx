'use client';

import React, { useState } from 'react';
import { Flame, ShoppingBag, Utensils } from 'lucide-react';
import { AthleticButton, MobileBottomSheet } from '@gym/ui';
import type { MemberCopy } from '../data/member-preview-data';

interface MealItem {
  id: string;
  name: string;
  calories: number;
  protein: number;
}

export function MemberNutritionView({ copy }: { copy: MemberCopy }) {
  const [meals, setMeals] = useState<MealItem[]>([
    { id: 'm1', name: 'Oats, Whey & Chia Bowl', calories: 460, protein: 34 },
    { id: 'm2', name: 'Grilled Chicken, Brown Rice & Greens', calories: 640, protein: 48 },
    { id: 'm3', name: 'Paneer Tikka & Millet Roti', calories: 520, protein: 32 },
  ]);
  const [logOpen, setLogOpen] = useState(false);
  const [mealName, setMealName] = useState('');
  const [mealCalories, setMealCalories] = useState('350');
  const [mealProtein, setMealProtein] = useState('25');

  const totalCalories = meals.reduce((sum, m) => sum + m.calories, 0);
  const totalProtein = meals.reduce((sum, m) => sum + m.protein, 0);

  function handleAddMeal(e: React.FormEvent) {
    e.preventDefault();
    if (!mealName.trim()) return;
    setMeals((prev) => [
      ...prev,
      {
        id: `m-${Date.now()}`,
        name: mealName.trim(),
        calories: Math.max(0, Number(mealCalories) || 0),
        protein: Math.max(0, Number(mealProtein) || 0),
      },
    ]);
    setMealName('');
    setLogOpen(false);
  }

  return (
    <div className="space-y-4">
      {/* Daily Macro Summary */}
      <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-[var(--brand-primary)]" />
            <h2 className="text-sm font-bold text-[var(--text-primary)]">{copy.macrosTitle}</h2>
          </div>
          <AthleticButton variant="primary" onClick={() => setLogOpen(true)}>
            {copy.logFoodCta}
          </AthleticButton>
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl bg-[var(--bg-surface-elevated)] p-3">
            <span className="text-[11px] text-[var(--text-secondary)]">Calories</span>
            <p className="tabular-nums mt-0.5 text-base font-extrabold text-[var(--brand-primary)]">
              {totalCalories} / 2,400
            </p>
          </div>
          <div className="rounded-xl bg-[var(--bg-surface-elevated)] p-3">
            <span className="text-[11px] text-[var(--text-secondary)]">Protein</span>
            <p className="tabular-nums mt-0.5 text-base font-extrabold text-[var(--status-success)]">
              {totalProtein} / 160 g
            </p>
          </div>
          <div className="rounded-xl bg-[var(--bg-surface-elevated)] p-3">
            <span className="text-[11px] text-[var(--text-secondary)]">Carbs</span>
            <p className="tabular-nums mt-0.5 text-base font-extrabold text-[var(--text-primary)]">
              195 / 250 g
            </p>
          </div>
          <div className="rounded-xl bg-[var(--bg-surface-elevated)] p-3">
            <span className="text-[11px] text-[var(--text-secondary)]">Fats</span>
            <p className="tabular-nums mt-0.5 text-base font-extrabold text-[var(--text-primary)]">
              54 / 70 g
            </p>
          </div>
        </div>
      </section>

      {/* Trainer-Assigned Diet Plan */}
      <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
        <span className="rounded-full bg-[var(--brand-primary)]/15 px-2.5 py-0.5 text-[10px] font-bold uppercase text-[var(--brand-primary)]">
          {copy.assignedPlanTitle}
        </span>
        <h3 className="mt-2 text-base font-bold text-[var(--text-primary)]">
          Lean Muscle Recomp · 2,400 kcal
        </h3>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Assigned by Coach Vikram · High-protein South Indian &amp; balanced whole-food meals.
        </p>
      </section>

      {/* Daily Meals */}
      <section className="space-y-2.5">
        <h3 className="text-sm font-bold text-[var(--text-primary)]">{copy.dailyMealsTitle}</h3>
        {meals.map((meal) => (
          <div
            key={meal.id}
            className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface-elevated)] text-[var(--brand-primary)]">
                <Utensils className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-[var(--text-primary)]">{meal.name}</p>
                <p className="tabular-nums text-xs text-[var(--text-secondary)]">
                  {meal.calories} kcal · {meal.protein}g protein
                </p>
              </div>
            </div>
          </div>
        ))}
      </section>

      {/* Diet Plans Marketplace (Separate Revenue Stream) */}
      <section className="space-y-2.5">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-4 w-4 text-[var(--brand-primary)]" />
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            {copy.dietMarketplaceTitle}
          </h3>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
            <span className="rounded-full bg-[var(--status-success)]/15 px-2.5 py-0.5 text-[10px] font-bold text-[var(--status-success)]">
              FREE
            </span>
            <h4 className="mt-2 text-sm font-bold text-[var(--text-primary)]">
              7-Day Hydration &amp; Clean Reset
            </h4>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Beginner hydration &amp; whole-food starter guide.
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
            <span className="rounded-full bg-[var(--brand-primary)]/15 px-2.5 py-0.5 text-[10px] font-bold text-[var(--brand-primary)]">
              PREMIUM · ₹499
            </span>
            <h4 className="mt-2 text-sm font-bold text-[var(--text-primary)]">
              12-Week Athletic Cut Protocol
            </h4>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Macro-timed meals &amp; grocery lists (M7 Diet Store).
            </p>
          </div>
        </div>
      </section>

      <MobileBottomSheet open={logOpen} title={copy.logFoodCta} onClose={() => setLogOpen(false)}>
        <form onSubmit={handleAddMeal} className="space-y-3 text-xs">
          <input
            type="text"
            placeholder="Meal name (e.g., Egg Bhurji & Chapati)"
            value={mealName}
            onChange={(e) => setMealName(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 text-sm text-[var(--text-primary)]"
            required
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              placeholder="Calories"
              value={mealCalories}
              onChange={(e) => setMealCalories(e.target.value)}
              className="min-h-[44px] rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 text-sm text-[var(--text-primary)]"
            />
            <input
              type="number"
              placeholder="Protein (g)"
              value={mealProtein}
              onChange={(e) => setMealProtein(e.target.value)}
              className="min-h-[44px] rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 text-sm text-[var(--text-primary)]"
            />
          </div>
          <AthleticButton type="submit" variant="primary" fullWidth>
            Save Meal
          </AthleticButton>
        </form>
      </MobileBottomSheet>
    </div>
  );
}
