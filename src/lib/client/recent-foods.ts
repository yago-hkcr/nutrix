'use client'

import type { FoodItem } from '@/lib/nutrition/types'

export interface RecentFoodEntry {
  food: FoodItem
  grams: number
  at: number
}

const STORAGE_KEY = 'nutrix_recent_foods_v1'
const MAX_RECENT = 12

/** Lista de alimentos usados recentemente neste aparelho (com a última quantidade escolhida). */
export function loadLocalRecentFoods(): RecentFoodEntry[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((e) => e && e.food && typeof e.food.id === 'number' && typeof e.food.name === 'string')
      .map((e) => ({ food: e.food as FoodItem, grams: Number(e.grams) > 0 ? Number(e.grams) : 100, at: Number(e.at) || 0 }))
      .slice(0, MAX_RECENT)
  } catch {
    return []
  }
}

/** Registra um alimento recém-adicionado no topo da lista de recentes. */
export function rememberRecentFood(food: FoodItem, grams: number): RecentFoodEntry[] {
  const entry: RecentFoodEntry = { food, grams: grams > 0 ? grams : 100, at: Date.now() }
  const current = loadLocalRecentFoods().filter((e) => e.food.id !== food.id)
  const next = [entry, ...current].slice(0, MAX_RECENT)
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {}
  return next
}
