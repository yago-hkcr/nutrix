/**
 * NUTRIX — Preparação para internacionalização (i18n)
 * Idioma inicial: português brasileiro (pt-BR). Estrutura pronta para inglês (en) e espanhol (es).
 */

export type Locale = 'pt-BR' | 'en'

type Dict = Record<string, string>

const ptBR: Dict = {
  'brand.tagline': 'Your body. Your performance.',
  'nav.dashboard': 'Dashboard',
  'nav.diary': 'Diário alimentar',
  'nav.planner': 'Plano alimentar',
  'nav.scanner': 'Scanner IA',
  'nav.foods': 'Alimentos',
  'nav.assistant': 'Assistente IA',
  'nav.evolution': 'Evolução & Treinos',
  'nav.admin': 'Painel Admin',
  'nav.profile': 'Perfil & Configurações',
  'nav.logout': 'Sair',
  'common.welcome': 'Bem-vindo',
  'common.caloriesDay': '/ dia',
  'common.water': 'Água',
}

const en: Dict = {
  'brand.tagline': 'Your body. Your performance.',
  'nav.dashboard': 'Dashboard',
  'nav.diary': 'Food diary',
  'nav.planner': 'Meal plan',
  'nav.scanner': 'AI Scanner',
  'nav.foods': 'Food database',
  'nav.assistant': 'AI Assistant',
  'nav.evolution': 'Progress & Training',
  'nav.admin': 'Admin Panel',
  'nav.profile': 'Profile & Settings',
  'nav.logout': 'Sign out',
  'common.welcome': 'Welcome',
  'common.caloriesDay': '/ day',
  'common.water': 'Water',
}

const DICTS: Record<Locale, Dict> = { 'pt-BR': ptBR, en }

export function t(locale: string | undefined, key: string): string {
  const loc: Locale = locale === 'en' ? 'en' : 'pt-BR'
  return DICTS[loc][key] ?? ptBR[key] ?? key
}
