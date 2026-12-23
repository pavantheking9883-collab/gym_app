'use client';

import React, { useEffect, useState } from 'react';
import { Clock, Pencil, Plus, Trash2, Utensils } from 'lucide-react';
import { SurfaceCard } from '@gym/ui';
import {
  DEFAULT_DIET_PLAN,
  type DietMealItem,
  loadDietPlan,
  saveDietPlan,
} from '../lib/tfci-planner-store';

export function EditableDietPlanCard({
  editorRole = 'MEMBER',
  showCheckboxes = true,
}: {
  editorRole?: 'OWNER' | 'MEMBER';
  showCheckboxes?: boolean;
}) {
  const [meals, setMeals] = useState<DietMealItem[]>(DEFAULT_DIET_PLAN);
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [time, setTime] = useState('09:00 AM');
  const [meal, setMeal] = useState('');
  const [qty, setQty] = useState('');
  const [macros, setMacros] = useState('');

  useEffect(() => {
    setMeals(loadDietPlan());
    try {
      setChecks(
        JSON.parse(window.localStorage.getItem('tfci_diet_checks') ?? '{}') as Record<
          string,
          boolean
        >,
      );
    } catch {
      // Ignore storage errors
    }
  }, []);

  function toggleMeal(id: string) {
    const next = { ...checks, [id]: !checks[id] };
    setChecks(next);
    try {
      window.localStorage.setItem('tfci_diet_checks', JSON.stringify(next));
    } catch {
      // Ignore
    }
  }

  function startEdit(item: DietMealItem) {
    setEditingId(item.id);
    setTime(item.time);
    setMeal(item.meal);
    setQty(item.qty);
    setMacros(item.macros);
    setShowForm(true);
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!meal.trim() || !time.trim()) return;
    let next: DietMealItem[];
    if (editingId) {
      next = meals.map((m) =>
        m.id === editingId
          ? {
              ...m,
              time: time.trim(),
              meal: meal.trim(),
              qty: qty.trim() || '1 serving',
              macros: macros.trim() || 'Custom',
              assignedBy: editorRole,
            }
          : m,
      );
    } else {
      next = [
        ...meals,
        {
          id: `d-${Date.now()}`,
          time: time.trim(),
          meal: meal.trim(),
          qty: qty.trim() || '1 serving',
          macros: macros.trim() || 'Custom',
          assignedBy: editorRole,
        },
      ];
    }
    setMeals(next);
    saveDietPlan(next);
    setEditingId(null);
    setMeal('');
    setQty('');
    setMacros('');
    setShowForm(false);
  }

  function deleteMeal(id: string) {
    const next = meals.filter((m) => m.id !== id);
    setMeals(next);
    saveDietPlan(next);
  }

  const mealsDone = meals.filter((d) => checks[d.id]).length;

  return (
    <SurfaceCard
      title={editorRole === 'OWNER' ? 'Member Diet Plan (Coach / Owner)' : 'Daily Diet Plan'}
      subtitle="Body-type plan · Editable by Owner/Coach or Member with exact times"
    >
      <div className="space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {showCheckboxes ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-secondary)]">
              <Utensils className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
              {mealsDone}/{meals.length} Meals Done
            </span>
          ) : (
            <span className="font-semibold text-[var(--text-secondary)]">
              {meals.length} Timed Meals
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setEditingId(null);
              setTime('09:00 AM');
              setMeal('');
              setQty('');
              setMacros('');
              setShowForm((v) => !v);
            }}
            className="inline-flex items-center gap-1 rounded-xl bg-[var(--brand-primary)] px-2.5 py-1.5 text-[11px] font-extrabold text-black"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{showForm ? 'Close' : 'Add Meal'}</span>
          </button>
        </div>

        {showForm ? (
          <form
            onSubmit={handleSave}
            className="space-y-2 rounded-2xl border border-[var(--brand-primary)]/40 bg-black/30 p-3"
          >
            <p className="font-extrabold text-[var(--brand-primary)]">
              {editingId ? 'Edit Meal' : 'Add Timed Meal'}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                placeholder="Time (e.g. 09:00 AM)"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2 text-[11px]"
              />
              <input
                type="text"
                placeholder="Macros (e.g. 420 kcal · 30g P)"
                value={macros}
                onChange={(e) => setMacros(e.target.value)}
                className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2 text-[11px]"
              />
            </div>
            <input
              type="text"
              required
              placeholder="What to eat (e.g. 4 Eggs + Oats + Banana)"
              value={meal}
              onChange={(e) => setMeal(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2 text-[11px]"
            />
            <input
              type="text"
              placeholder="Quantity (e.g. 1 bowl)"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2 text-[11px]"
            />
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="rounded-xl bg-[var(--brand-primary)] px-3 py-2 text-[11px] font-extrabold text-black"
              >
                {editingId ? 'Save Meal' : 'Add to Plan'}
              </button>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-xl border border-[var(--border-default)] px-3 py-2 text-[11px] font-bold"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : null}

        {meals.map((item) => {
          const checked = Boolean(checks[item.id]);
          return (
            <div
              key={item.id}
              className={`flex items-start gap-2.5 rounded-xl border p-3 transition ${
                showCheckboxes && checked
                  ? 'border-emerald-500/45 bg-emerald-500/10'
                  : 'border-[var(--border-default)] bg-[var(--bg-surface-elevated)]'
              }`}
            >
              {showCheckboxes ? (
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleMeal(item.id)}
                  className="mt-1 h-4 w-4 shrink-0 accent-[#facc15]"
                />
              ) : null}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded bg-[var(--brand-primary)]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--brand-primary)]">
                    <Clock className="h-3 w-3" />
                    {item.time}
                  </span>
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-bold text-neutral-300">
                    {item.assignedBy}
                  </span>
                  <span className="text-[10px] font-bold text-neutral-300">{item.macros}</span>
                </div>
                <p
                  className={`mt-1 text-xs font-extrabold ${
                    showCheckboxes && checked ? 'line-through opacity-75' : ''
                  }`}
                >
                  {item.meal}
                </p>
                <p className="text-[10px] text-[var(--text-secondary)]">Qty: {item.qty}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  aria-label={`Edit ${item.meal}`}
                  onClick={() => startEdit(item)}
                  className="rounded-lg border border-[var(--border-default)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--brand-primary)]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${item.meal}`}
                  onClick={() => deleteMeal(item.id)}
                  className="rounded-lg border border-rose-500/30 p-1.5 text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </SurfaceCard>
  );
}
