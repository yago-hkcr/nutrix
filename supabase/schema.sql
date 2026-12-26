-- ============================================================================
-- NUTRIX — Esquema PostgreSQL + Row Level Security (Supabase) [OPCIONAL]
--
-- ATENÇÃO: a aplicação NUTRIX roda imediatamente de fábrica com backend próprio
-- Next.js + SQLite (node:sqlite) e isolamento por usuário no servidor — custo R$ 0,
-- sem precisar de conta Supabase.
--
-- Este script é fornecido como caminho opcional de migração caso você queira subir
-- seu próprio projeto Supabase (plano Free). Ele cria todas as tabelas principais
-- com chaves estrangeiras, índices e políticas RLS reais usando auth.uid().
-- Execute no SQL Editor do seu projeto Supabase.
-- ============================================================================

-- Fontes de alimentos (leitura pública, escrita apenas admin/service_role)
CREATE TABLE IF NOT EXISTS public.food_sources (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  license TEXT,
  url TEXT,
  attribution TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Perfil do atleta (1:1 com auth.users do Supabase)
CREATE TABLE IF NOT EXISTS public.athlete_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL DEFAULT auth.uid()::text,
  full_name TEXT,
  age INTEGER CHECK (age BETWEEN 12 AND 100),
  sex TEXT CHECK (sex IN ('male', 'female')),
  height_cm NUMERIC(5,2) CHECK (height_cm BETWEEN 120 AND 230),
  weight_kg NUMERIC(6,2) CHECK (weight_kg BETWEEN 30 AND 350),
  body_fat_pct NUMERIC(4,1),
  muscle_mass_kg NUMERIC(5,2),
  lean_mass_kg NUMERIC(5,2),
  country TEXT DEFAULT 'Brasil',
  unit_system TEXT DEFAULT 'metric',
  sport TEXT,
  weekly_workouts INTEGER DEFAULT 0,
  avg_workout_duration_min INTEGER DEFAULT 60,
  intensity TEXT DEFAULT 'moderate',
  workout_times JSONB DEFAULT '[]'::jsonb,
  non_exercise_activity TEXT DEFAULT 'light',
  climate TEXT DEFAULT 'temperate',
  allergies JSONB DEFAULT '[]'::jsonb,
  intolerances JSONB DEFAULT '[]'::jsonb,
  preferences JSONB DEFAULT '[]'::jsonb,
  religious_restrictions JSONB DEFAULT '[]'::jsonb,
  disliked_foods JSONB DEFAULT '[]'::jsonb,
  budget_level TEXT DEFAULT 'medium',
  meals_per_day INTEGER DEFAULT 4,
  desired_meals JSONB DEFAULT '[]'::jsonb,
  health_conditions JSONB DEFAULT '[]'::jsonb,
  pregnant BOOLEAN NOT NULL DEFAULT false,
  eating_disorder_history BOOLEAN NOT NULL DEFAULT false,
  objective TEXT NOT NULL DEFAULT 'hypertrophy',
  target_weight_kg NUMERIC(6,2),
  lgpd_consent_at TIMESTAMPTZ,
  onboarding_completed BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.body_measurements (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT auth.uid()::text,
  measured_at DATE NOT NULL,
  weight_kg NUMERIC(6,2),
  body_fat_pct NUMERIC(4,1),
  muscle_mass_kg NUMERIC(5,2),
  lean_mass_kg NUMERIC(5,2),
  circumferences JSONB DEFAULT '{}'::jsonb,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_body_measurements_owner_date ON public.body_measurements(owner_id, measured_at);

CREATE TABLE IF NOT EXISTS public.food_items (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id TEXT DEFAULT auth.uid()::text, -- NULL = catálogo global público
  source_id BIGINT NOT NULL REFERENCES public.food_sources(id),
  external_id TEXT,
  name TEXT NOT NULL,
  international_name TEXT,
  category TEXT NOT NULL DEFAULT 'other',
  brand TEXT,
  barcode TEXT,
  calories_100g NUMERIC(7,2),
  protein_100g NUMERIC(6,2),
  carbs_100g NUMERIC(6,2),
  fat_100g NUMERIC(6,2),
  saturated_fat_100g NUMERIC(6,2),
  fiber_100g NUMERIC(6,2),
  sugars_100g NUMERIC(6,2),
  sodium_mg_100g NUMERIC(9,2),
  serving_size_g NUMERIC(7,2),
  unit_weight_g NUMERIC(7,2),
  prep_state TEXT NOT NULL DEFAULT 'unknown' CHECK (prep_state IN ('raw','cooked','baked','fried','processed','prepared','dry','unknown')),
  country TEXT DEFAULT 'BR',
  image_url TEXT,
  allergens JSONB DEFAULT '[]'::jsonb,
  verified BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_food_items_name ON public.food_items USING gin (to_tsvector('simple', name));
CREATE INDEX IF NOT EXISTS idx_food_items_barcode ON public.food_items(barcode);
CREATE INDEX IF NOT EXISTS idx_food_items_category ON public.food_items(category);

CREATE TABLE IF NOT EXISTS public.food_nutrients (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  food_id BIGINT NOT NULL REFERENCES public.food_items(id) ON DELETE CASCADE,
  nutrient_code TEXT NOT NULL,
  name TEXT NOT NULL,
  amount NUMERIC(12,3) NOT NULL,
  unit TEXT NOT NULL,
  per_amount_g NUMERIC DEFAULT 100
);

CREATE TABLE IF NOT EXISTS public.food_portions (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  food_id BIGINT NOT NULL REFERENCES public.food_items(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  weight_g NUMERIC(7,2) NOT NULL CHECK (weight_g > 0),
  unit TEXT DEFAULT 'g'
);

CREATE TABLE IF NOT EXISTS public.food_barcodes (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  food_id BIGINT NOT NULL REFERENCES public.food_items(id) ON DELETE CASCADE,
  barcode TEXT NOT NULL UNIQUE,
  source_id BIGINT REFERENCES public.food_sources(id),
  country TEXT
);

CREATE TABLE IF NOT EXISTS public.recipes (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT auth.uid()::text,
  name TEXT NOT NULL,
  servings NUMERIC(6,2) NOT NULL CHECK (servings > 0),
  instructions TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.recipe_ingredients (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  recipe_id BIGINT NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE,
  food_id BIGINT REFERENCES public.food_items(id),
  quantity_g NUMERIC(8,2) NOT NULL CHECK (quantity_g > 0)
);

CREATE TABLE IF NOT EXISTS public.meal_plans (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT auth.uid()::text,
  name TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('daily', 'weekly')),
  start_date DATE NOT NULL,
  objective TEXT NOT NULL,
  target_calories NUMERIC(8,1),
  target_protein_g NUMERIC(8,1),
  target_carbs_g NUMERIC(8,1),
  target_fat_g NUMERIC(8,1),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.meal_plan_items (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  plan_id BIGINT NOT NULL REFERENCES public.meal_plans(id) ON DELETE CASCADE,
  day_of_week INTEGER NOT NULL DEFAULT 0,
  meal_type TEXT NOT NULL,
  meal_label TEXT NOT NULL,
  food_id BIGINT REFERENCES public.food_items(id) ON DELETE SET NULL,
  quantity_g NUMERIC(8,2) NOT NULL,
  calories NUMERIC(8,1) NOT NULL,
  protein_g NUMERIC(8,1) NOT NULL,
  carbs_g NUMERIC(8,1) NOT NULL,
  fat_g NUMERIC(8,1) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.food_diary (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT auth.uid()::text,
  entry_date DATE NOT NULL,
  meal_type TEXT NOT NULL,
  meal_label TEXT NOT NULL,
  photo_path TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_food_diary_owner_date ON public.food_diary(owner_id, entry_date);

CREATE TABLE IF NOT EXISTS public.food_diary_items (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  diary_id BIGINT NOT NULL REFERENCES public.food_diary(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL DEFAULT auth.uid()::text,
  food_id BIGINT REFERENCES public.food_items(id) ON DELETE SET NULL,
  food_name TEXT NOT NULL,
  quantity_g NUMERIC(8,2) NOT NULL CHECK (quantity_g > 0),
  calories NUMERIC(8,1) NOT NULL,
  protein_g NUMERIC(8,1),
  carbs_g NUMERIC(8,1),
  fat_g NUMERIC(8,1),
  fiber_g NUMERIC(8,1),
  source_label TEXT
);

CREATE TABLE IF NOT EXISTS public.training_sessions (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT auth.uid()::text,
  session_date DATE NOT NULL,
  modality TEXT NOT NULL,
  duration_min NUMERIC(6,1) NOT NULL CHECK (duration_min > 0),
  intensity TEXT DEFAULT 'moderate',
  calories_burned_est NUMERIC(8,1),
  notes TEXT
);

CREATE TABLE IF NOT EXISTS public.hydration_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT auth.uid()::text,
  log_date DATE NOT NULL,
  logged_at TEXT NOT NULL,
  amount_ml INTEGER NOT NULL CHECK (amount_ml > 0 AND amount_ml <= 3000)
);

CREATE TABLE IF NOT EXISTS public.nutrition_goals (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT auth.uid()::text,
  objective TEXT NOT NULL,
  calories_kcal NUMERIC(8,1) NOT NULL,
  protein_g NUMERIC(8,1) NOT NULL,
  carbs_g NUMERIC(8,1) NOT NULL,
  fat_g NUMERIC(8,1) NOT NULL,
  water_ml NUMERIC(8,1) NOT NULL,
  bmr_kcal NUMERIC(8,1) NOT NULL,
  tdee_kcal NUMERIC(8,1) NOT NULL,
  method_bmr TEXT NOT NULL,
  method_tdee TEXT NOT NULL,
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  is_current BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.progress_history (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT auth.uid()::text,
  recorded_at DATE NOT NULL,
  weight_kg NUMERIC(6,2),
  body_fat_pct NUMERIC(4,1),
  waist_cm NUMERIC(5,1),
  notes TEXT
);

-- ============================================================================
-- HABILITANDO RLS EM TODAS AS TABELAS
-- ============================================================================
ALTER TABLE public.food_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.athlete_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.body_measurements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_nutrients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_portions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_barcodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipe_ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meal_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meal_plan_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_diary ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_diary_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.training_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hydration_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nutrition_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.progress_history ENABLE ROW LEVEL SECURITY;

-- Grants padrão para role authenticated
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT SELECT ON public.food_sources TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.athlete_profiles, public.body_measurements, public.food_items,
  public.food_nutrients, public.food_portions, public.food_barcodes,
  public.recipes, public.recipe_ingredients, public.meal_plans, public.meal_plan_items,
  public.food_diary, public.food_diary_items, public.training_sessions,
  public.hydration_logs, public.nutrition_goals, public.progress_history TO authenticated;

-- Catálogo global legível por autenticados; inserções privadas exigem dono
DROP POLICY IF EXISTS food_sources_read ON public.food_sources;
CREATE POLICY food_sources_read ON public.food_sources FOR SELECT TO authenticated USING (true);

-- Helper macro SQL: tabelas de dono direto (owner_id = auth.uid()::text)
DO $$
DECLARE
  t TEXT;
  owner_tables TEXT[] := ARRAY[
    'athlete_profiles','body_measurements','recipes','meal_plans',
    'food_diary','food_diary_items','training_sessions','hydration_logs',
    'nutrition_goals','progress_history'
  ];
BEGIN
  FOREACH t IN ARRAY owner_tables LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_owner_all ON public.%I', t, t);
    EXECUTE format(
      'CREATE POLICY %I_owner_all ON public.%I FOR ALL TO authenticated USING (owner_id = auth.uid()::text) WITH CHECK (owner_id = auth.uid()::text)',
      t, t
    );
  END LOOP;
END $$;

-- Perfil: garantir consistência user_id = auth.uid()
DROP POLICY IF EXISTS athlete_profiles_uid ON public.athlete_profiles;
CREATE POLICY athlete_profiles_uid ON public.athlete_profiles FOR ALL TO authenticated
  USING (user_id = auth.uid() AND owner_id = auth.uid()::text)
  WITH CHECK (user_id = auth.uid() AND owner_id = auth.uid()::text);

-- Alimentos: leitura de catálogo global ou próprio; escrita apenas em alimentos do dono
DROP POLICY IF EXISTS food_items_select ON public.food_items;
CREATE POLICY food_items_select ON public.food_items FOR SELECT TO authenticated
  USING (owner_id IS NULL OR owner_id = auth.uid()::text);
DROP POLICY IF EXISTS food_items_insert ON public.food_items;
CREATE POLICY food_items_insert ON public.food_items FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid()::text);
DROP POLICY IF EXISTS food_items_update ON public.food_items;
CREATE POLICY food_items_update ON public.food_items FOR UPDATE TO authenticated
  USING (owner_id = auth.uid()::text) WITH CHECK (owner_id = auth.uid()::text);
DROP POLICY IF EXISTS food_items_delete ON public.food_items;
CREATE POLICY food_items_delete ON public.food_items FOR DELETE TO authenticated
  USING (owner_id = auth.uid()::text);

-- Tabelas filhas referenciando alimentos/receitas/planos/diários (proteção por relação com dono)
DROP POLICY IF EXISTS food_nutrients_rw ON public.food_nutrients;
CREATE POLICY food_nutrients_rw ON public.food_nutrients FOR ALL TO authenticated USING (
  EXISTS (SELECT 1 FROM public.food_items f WHERE f.id = food_id AND (f.owner_id IS NULL OR f.owner_id = auth.uid()::text))
);
DROP POLICY IF EXISTS food_portions_rw ON public.food_portions;
CREATE POLICY food_portions_rw ON public.food_portions FOR ALL TO authenticated USING (
  EXISTS (SELECT 1 FROM public.food_items f WHERE f.id = food_id AND (f.owner_id IS NULL OR f.owner_id = auth.uid()::text))
);
DROP POLICY IF EXISTS food_barcodes_rw ON public.food_barcodes;
CREATE POLICY food_barcodes_rw ON public.food_barcodes FOR ALL TO authenticated USING (
  EXISTS (SELECT 1 FROM public.food_items f WHERE f.id = food_id AND (f.owner_id IS NULL OR f.owner_id = auth.uid()::text))
);
DROP POLICY IF EXISTS recipe_ingredients_owner ON public.recipe_ingredients;
CREATE POLICY recipe_ingredients_owner ON public.recipe_ingredients FOR ALL TO authenticated USING (
  EXISTS (SELECT 1 FROM public.recipes r WHERE r.id = recipe_id AND r.owner_id = auth.uid()::text)
) WITH CHECK (
  EXISTS (SELECT 1 FROM public.recipes r WHERE r.id = recipe_id AND r.owner_id = auth.uid()::text)
);
DROP POLICY IF EXISTS meal_plan_items_owner ON public.meal_plan_items;
CREATE POLICY meal_plan_items_owner ON public.meal_plan_items FOR ALL TO authenticated USING (
  EXISTS (SELECT 1 FROM public.meal_plans p WHERE p.id = plan_id AND p.owner_id = auth.uid()::text)
) WITH CHECK (
  EXISTS (SELECT 1 FROM public.meal_plans p WHERE p.id = plan_id AND p.owner_id = auth.uid()::text)
);
