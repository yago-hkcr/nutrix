/**
 * NUTRIX — Esquema relacional completo (SQLite via node:sqlite).
 * Todas as tabelas solicitadas no projeto estão presentes, com chaves estrangeiras,
 * índices, restrições de integridade e isolamento por usuário (owner_id / user_id).
 */

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin')),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended')),
  locale TEXT NOT NULL DEFAULT 'pt-BR',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  ip TEXT,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_token ON auth_sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id);

CREATE TABLE IF NOT EXISTS athlete_profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  full_name TEXT,
  age INTEGER,
  sex TEXT CHECK(sex IN ('male','female') OR sex IS NULL),
  height_cm REAL,
  weight_kg REAL,
  country TEXT DEFAULT 'Brasil',
  unit_system TEXT DEFAULT 'metric',
  body_fat_pct REAL,
  muscle_mass_kg REAL,
  lean_mass_kg REAL,
  circumferences_json TEXT DEFAULT '{}',
  sport TEXT,
  weekly_workouts INTEGER DEFAULT 0,
  avg_workout_duration_min INTEGER DEFAULT 60,
  intensity TEXT DEFAULT 'moderate',
  workout_times_json TEXT DEFAULT '[]',
  experience_level TEXT,
  non_exercise_activity TEXT DEFAULT 'light',
  climate TEXT DEFAULT 'temperate',
  allergies_json TEXT DEFAULT '[]',
  intolerances_json TEXT DEFAULT '[]',
  preferences_json TEXT DEFAULT '[]',
  religious_restrictions_json TEXT DEFAULT '[]',
  disliked_foods_json TEXT DEFAULT '[]',
  monthly_budget_brl REAL,
  budget_level TEXT DEFAULT 'medium',
  meals_per_day INTEGER DEFAULT 4,
  desired_meals_json TEXT DEFAULT '[]',
  health_conditions_json TEXT DEFAULT '[]',
  pregnant INTEGER NOT NULL DEFAULT 0,
  eating_disorder_history INTEGER NOT NULL DEFAULT 0,
  objective TEXT DEFAULT 'hypertrophy',
  target_weight_kg REAL,
  lgpd_consent_at TEXT,
  onboarding_completed INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS body_measurements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  measured_at TEXT NOT NULL,
  weight_kg REAL,
  body_fat_pct REAL,
  muscle_mass_kg REAL,
  lean_mass_kg REAL,
  neck_cm REAL,
  waist_cm REAL,
  hip_cm REAL,
  chest_cm REAL,
  arm_cm REAL,
  thigh_cm REAL,
  calf_cm REAL,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_body_measurements_user_date ON body_measurements(user_id, measured_at);

CREATE TABLE IF NOT EXISTS food_sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  license TEXT,
  url TEXT,
  attribution TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS food_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  source_id INTEGER NOT NULL REFERENCES food_sources(id),
  external_id TEXT,
  name TEXT NOT NULL,
  international_name TEXT,
  category TEXT NOT NULL DEFAULT 'other',
  brand TEXT,
  barcode TEXT,
  calories_100g REAL,
  protein_100g REAL,
  carbs_100g REAL,
  fat_100g REAL,
  saturated_fat_100g REAL,
  fiber_100g REAL,
  sugars_100g REAL,
  sodium_mg_100g REAL,
  vitamins_json TEXT,
  minerals_json TEXT,
  serving_size_g REAL,
  serving_label TEXT,
  unit_weight_g REAL,
  prep_state TEXT NOT NULL DEFAULT 'unknown',
  country TEXT DEFAULT 'BR',
  budget_tier TEXT DEFAULT 'medium',
  image_url TEXT,
  allergens_json TEXT DEFAULT '[]',
  tags_json TEXT DEFAULT '[]',
  reference_label TEXT,
  search_text TEXT,
  verified INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(source_id, external_id)
);
CREATE INDEX IF NOT EXISTS idx_food_items_name ON food_items(name);
CREATE INDEX IF NOT EXISTS idx_food_items_category ON food_items(category);
CREATE INDEX IF NOT EXISTS idx_food_items_owner ON food_items(owner_id);
CREATE INDEX IF NOT EXISTS idx_food_items_prep ON food_items(prep_state);

CREATE TABLE IF NOT EXISTS food_nutrients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  food_id INTEGER NOT NULL REFERENCES food_items(id) ON DELETE CASCADE,
  nutrient_code TEXT NOT NULL,
  name TEXT NOT NULL,
  amount REAL NOT NULL,
  unit TEXT NOT NULL,
  per_amount_g REAL NOT NULL DEFAULT 100
);
CREATE INDEX IF NOT EXISTS idx_food_nutrients_food ON food_nutrients(food_id);

CREATE TABLE IF NOT EXISTS food_portions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  food_id INTEGER NOT NULL REFERENCES food_items(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  weight_g REAL NOT NULL CHECK(weight_g > 0),
  unit TEXT NOT NULL DEFAULT 'g'
);
CREATE INDEX IF NOT EXISTS idx_food_portions_food ON food_portions(food_id);

CREATE TABLE IF NOT EXISTS food_barcodes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  food_id INTEGER NOT NULL REFERENCES food_items(id) ON DELETE CASCADE,
  barcode TEXT NOT NULL UNIQUE,
  source_id INTEGER REFERENCES food_sources(id),
  country TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_food_barcodes_code ON food_barcodes(barcode);

CREATE TABLE IF NOT EXISTS recipes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  servings REAL NOT NULL DEFAULT 1 CHECK(servings > 0),
  prep_time_min INTEGER,
  category TEXT DEFAULT 'recipes',
  instructions TEXT,
  total_weight_g REAL,
  is_public INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS recipe_ingredients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  food_id INTEGER REFERENCES food_items(id) ON DELETE SET NULL,
  quantity_g REAL NOT NULL CHECK(quantity_g > 0),
  notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_recipe_ingredients_recipe ON recipe_ingredients(recipe_id);

CREATE TABLE IF NOT EXISTS meal_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  scope TEXT NOT NULL CHECK(scope IN ('daily','weekly')),
  start_date TEXT NOT NULL,
  objective TEXT NOT NULL,
  target_calories REAL,
  target_protein_g REAL,
  target_carbs_g REAL,
  target_fat_g REAL,
  meals_config_json TEXT DEFAULT '[]',
  days_summary_json TEXT DEFAULT '[]',
  generation_meta_json TEXT DEFAULT '{}',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_meal_plans_owner ON meal_plans(owner_id, is_active);

CREATE TABLE IF NOT EXISTS meal_plan_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id INTEGER NOT NULL REFERENCES meal_plans(id) ON DELETE CASCADE,
  day_of_week INTEGER NOT NULL DEFAULT 0,
  meal_type TEXT NOT NULL,
  meal_label TEXT NOT NULL,
  food_id INTEGER REFERENCES food_items(id) ON DELETE SET NULL,
  recipe_id INTEGER REFERENCES recipes(id) ON DELETE SET NULL,
  food_name TEXT NOT NULL,
  prep_state TEXT,
  quantity_g REAL NOT NULL CHECK(quantity_g >= 0),
  calories REAL NOT NULL,
  protein_g REAL NOT NULL,
  carbs_g REAL NOT NULL,
  fat_g REAL NOT NULL,
  fiber_g REAL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  alternatives_json TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS idx_meal_plan_items_plan ON meal_plan_items(plan_id, day_of_week, meal_type);

CREATE TABLE IF NOT EXISTS food_diary (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entry_date TEXT NOT NULL,
  meal_type TEXT NOT NULL,
  meal_label TEXT NOT NULL,
  photo_id INTEGER REFERENCES meal_photos(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_food_diary_owner_date ON food_diary(owner_id, entry_date);

CREATE TABLE IF NOT EXISTS food_diary_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  diary_id INTEGER NOT NULL REFERENCES food_diary(id) ON DELETE CASCADE,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  food_id INTEGER REFERENCES food_items(id) ON DELETE SET NULL,
  recipe_id INTEGER REFERENCES recipes(id) ON DELETE SET NULL,
  food_name TEXT NOT NULL,
  prep_state TEXT,
  quantity_g REAL NOT NULL CHECK(quantity_g > 0),
  calories REAL NOT NULL,
  protein_g REAL,
  carbs_g REAL,
  fat_g REAL,
  saturated_fat_g REAL,
  fiber_g REAL,
  sodium_mg REAL,
  source_label TEXT,
  confidence REAL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_food_diary_items_diary ON food_diary_items(diary_id);
CREATE INDEX IF NOT EXISTS idx_food_diary_items_owner ON food_diary_items(owner_id);

CREATE TABLE IF NOT EXISTS meal_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mime_type TEXT NOT NULL,
  data BLOB NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS training_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_date TEXT NOT NULL,
  start_time TEXT,
  modality TEXT NOT NULL,
  duration_min REAL NOT NULL CHECK(duration_min > 0 AND duration_min <= 600),
  intensity TEXT NOT NULL DEFAULT 'moderate',
  perceived_exertion INTEGER,
  calories_burned_est REAL,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_training_owner_date ON training_sessions(owner_id, session_date);

CREATE TABLE IF NOT EXISTS hydration_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  log_date TEXT NOT NULL,
  logged_at TEXT NOT NULL,
  amount_ml INTEGER NOT NULL CHECK(amount_ml > 0 AND amount_ml <= 3000),
  source TEXT DEFAULT 'water',
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_hydration_owner_date ON hydration_logs(owner_id, log_date);

CREATE TABLE IF NOT EXISTS nutrition_goals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  objective TEXT NOT NULL,
  calories_kcal REAL NOT NULL,
  protein_g REAL NOT NULL,
  carbs_g REAL NOT NULL,
  fat_g REAL NOT NULL,
  fiber_g REAL,
  water_ml REAL NOT NULL,
  bmr_kcal REAL NOT NULL,
  tdee_kcal REAL NOT NULL,
  exercise_kcal REAL,
  lean_mass_kg REAL,
  method_bmr TEXT NOT NULL,
  method_tdee TEXT NOT NULL,
  breakdown_json TEXT NOT NULL,
  effective_from TEXT NOT NULL,
  reason TEXT,
  is_current INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_nutrition_goals_owner ON nutrition_goals(owner_id, is_current);

CREATE TABLE IF NOT EXISTS progress_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recorded_at TEXT NOT NULL,
  weight_kg REAL,
  body_fat_pct REAL,
  lean_mass_kg REAL,
  waist_cm REAL,
  avg_calories_7d REAL,
  avg_protein_7d REAL,
  adherence_pct REAL,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_progress_owner_date ON progress_history(owner_id, recorded_at);

CREATE TABLE IF NOT EXISTS shopping_checks (
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id INTEGER NOT NULL REFERENCES meal_plans(id) ON DELETE CASCADE,
  item_key TEXT NOT NULL,
  checked INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (owner_id, plan_id, item_key)
);

CREATE TABLE IF NOT EXISTS ai_usage_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  feature TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  error_code TEXT,
  duration_ms INTEGER,
  estimated_cost_usd REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ai_usage_created ON ai_usage_logs(created_at);

CREATE TABLE IF NOT EXISTS sync_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL,
  operation TEXT NOT NULL,
  query TEXT,
  status TEXT NOT NULL,
  items_synced INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  duration_ms INTEGER,
  triggered_by TEXT DEFAULT 'user',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sync_logs_created ON sync_logs(created_at);

CREATE TABLE IF NOT EXISTS food_corrections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  food_id INTEGER REFERENCES food_items(id) ON DELETE CASCADE,
  reported_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  issue_type TEXT NOT NULL,
  payload_json TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS api_cache (
  cache_key TEXT PRIMARY KEY,
  payload_json TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('user','assistant')),
  content TEXT NOT NULL,
  provider TEXT,
  model TEXT,
  meta_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_chat_owner_conv ON chat_messages(owner_id, conversation_id, id);
`

/**
 * Camada de sincronização local-first (documentos versionados por usuário).
 * Aplicada sempre de forma idempotente — inclusive em bancos já existentes.
 * O cliente guarda o dado principal no aparelho; aqui ficam apenas deltas versionados.
 */
export const SYNC_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS sync_records (
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  collection TEXT NOT NULL,
  record_id TEXT NOT NULL,
  data_json TEXT,
  version INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (owner_id, collection, record_id)
);
CREATE INDEX IF NOT EXISTS idx_sync_records_owner_version ON sync_records(owner_id, version);

CREATE TABLE IF NOT EXISTS sync_devices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  cursor INTEGER NOT NULL DEFAULT 0,
  last_seen_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(owner_id, device_id)
);
CREATE INDEX IF NOT EXISTS idx_sync_devices_owner ON sync_devices(owner_id);
`
