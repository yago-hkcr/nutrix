/**
 * Integração oficial USDA FoodData Central (servidor apenas).
 * - Chave mantida em process.env (padrão gratuito DEMO_KEY embutido, sem cadastro).
 * - Cache em banco (api_cache), retry com backoff, tratamento de 429, log de sync.
 * - Distingue estado de preparo pela descrição e dataType oficiais.
 */

import { fetchWithRetry, IntegrationError } from './http-retry'
import { findFoodById, logSync, setCache, getCached, upsertFoodRecord, type ExternalFoodPayload } from '../db/food-repo'
import { kJToKcal } from '../nutrition/units'
import type { FoodItem, PrepState } from '../nutrition/types'
import { normalizeText } from '../nutrition/food-search'

const PT_EN_TERMS: [string, string][] = [
  ['peito de frango', 'chicken breast'],
  ['frango', 'chicken'],
  ['arroz integral', 'brown rice'],
  ['arroz', 'rice'],
  ['feijao preto', 'black beans'],
  ['feijao carioca', 'pinto beans'],
  ['feijao', 'beans'],
  ['carne moida', 'ground beef'],
  ['carne bovina', 'beef'],
  ['carne de boi', 'beef'],
  ['patinho', 'beef round'],
  ['alcatra', 'beef top sirloin'],
  ['coxao', 'beef round'],
  ['patinho moido', 'ground beef'],
  ['lombo suino', 'pork loin'],
  ['pescoco', 'pork'],
  ['porco', 'pork'],
  ['batata doce', 'sweet potato'],
  ['batata inglesa', 'potato'],
  ['batata frita', 'french fries'],
  ['batata', 'potato'],
  ['mandioca', 'cassava'],
  ['aipim', 'cassava'],
  ['ovo de galinha', 'egg'],
  ['ovos', 'eggs'],
  ['ovo', 'egg'],
  ['leite integral', 'whole milk'],
  ['leite desnatado', 'skim milk'],
  ['leite', 'milk'],
  ['iogurte natural', 'plain yogurt'],
  ['iogurte grego', 'greek yogurt'],
  ['iogurte', 'yogurt'],
  ['queijo mussarela', 'mozzarella cheese'],
  ['queijo muçarela', 'mozzarella cheese'],
  ['queijo cottage', 'cottage cheese'],
  ['queijo parmesao', 'parmesan cheese'],
  ['queijo', 'cheese'],
  ['pao frances', 'french bread roll'],
  ['pao integral', 'whole wheat bread'],
  ['pao de forma', 'bread'],
  ['pao', 'bread'],
  ['macarrao integral', 'whole wheat pasta'],
  ['macarrao', 'spaghetti pasta'],
  ['massa', 'pasta'],
  ['aveia', 'oats'],
  ['tapioca', 'tapioca'],
  ['whey protein', 'whey protein powder'],
  ['whey', 'whey protein'],
  ['creatina', 'creatine'],
  ['peixe', 'fish'],
  ['salmão', 'salmon'],
  ['salmao', 'salmon'],
  ['tilapia', 'tilapia'],
  ['atum', 'tuna'],
  ['sardinha', 'sardines'],
  ['bacalhau', 'cod fish'],
  ['camarao', 'shrimp'],
  ['lentilha', 'lentils'],
  ['graodebico', 'chickpeas'],
  ['grao de bico', 'chickpeas'],
  ['soja', 'soy'],
  ['brocolis', 'broccoli'],
  ['brócolis', 'broccoli'],
  ['cenoura', 'carrots'],
  ['couve', 'kale'],
  ['espinafre', 'spinach'],
  ['alface', 'lettuce'],
  ['tomate', 'tomato'],
  ['cebola', 'onion'],
  ['abobrinha', 'zucchini'],
  ['abobora', 'pumpkin'],
  ['abóbora', 'pumpkin'],
  ['vagem', 'green beans'],
  ['milho', 'sweet corn'],
  ['maçã', 'apple'],
  ['maca', 'apple'],
  ['banana', 'banana'],
  ['mamao', 'papaya'],
  ['mamão', 'papaya'],
  ['manga', 'mango'],
  ['morango', 'strawberry'],
  ['uva', 'grapes'],
  ['melancia', 'watermelon'],
  ['abacaxi', 'pineapple'],
  ['laranja', 'orange'],
  ['limao', 'lemon'],
  ['limão', 'lemon'],
  ['goiaba', 'guava'],
  ['maracuja', 'passion fruit'],
  ['açaí', 'acai'],
  ['acai', 'acai'],
  ['abacate', 'avocado'],
  ['coco', 'coconut'],
  ['amendoim', 'peanuts'],
  ['castanha de caju', 'cashew nuts'],
  ['castanha do para', 'brazil nuts'],
  ['castanha', 'nuts'],
  ['nozes', 'walnuts'],
  ['amendoas', 'almonds'],
  ['amêndoas', 'almonds'],
  ['azeite', 'olive oil'],
  ['azeitona', 'olives'],
  ['oleo de coco', 'coconut oil'],
  ['cafe', 'coffee'],
  ['café', 'coffee'],
  ['cha verde', 'green tea'],
  ['chocolate', 'chocolate'],
  ['sorvete', 'ice cream'],
  ['pizza', 'pizza'],
  ['hamburguer', 'hamburger'],
  ['lasanha', 'lasagna'],
]

export function translateFoodQueryToEnglish(query: string): string {
  let text = ' ' + normalizeText(query) + ' '
  // ordenar pelos termos mais longos primeiro
  const sorted = [...PT_EN_TERMS].sort((a, b) => b[0].length - a[0].length)
  for (const [pt, en] of sorted) {
    const npt = ' ' + normalizeText(pt) + ' '
    if (text.includes(npt)) {
      text = text.replace(npt, ' ' + en + ' ')
    }
  }
  text = text.replace(/\s+/g, ' ').trim()
  // Adiciona pista de preparo comum em PT
  const nq = normalizeText(query)
  if (/\b(cozido|cozida|grelhado|grelhada)\b/.test(nq) && !text.includes('cooked')) text += ' cooked'
  else if (/\b(assado|assada)\b/.test(nq) && !text.includes('baked')) text += ' baked'
  else if (/\b(frito|frita)\b/.test(nq) && !text.includes('fried')) text += ' fried'
  else if (/\bcru(a|o)?\b/.test(nq) && !text.includes('raw')) text += ' raw'
  return text || query
}

export function detectUsdaPrepState(description: string, dataType: string): PrepState {
  const d = (description || '').toLowerCase()
  if (dataType === 'Branded') {
    if (/\b(raw|uncooked)\b/.test(d)) return 'raw'
    if (/\b(fried)\b/.test(d)) return 'fried'
    return 'processed'
  }
  if (/\b(raw|fresh|unprepared|dry)\b/.test(d)) {
    if (/\bdry\b/.test(d) && !/\braw\b/.test(d)) return 'dry'
    return 'raw'
  }
  if (/\bfried\b/.test(d)) return 'fried'
  if (/\b(baked|roasted)\b/.test(d)) return 'baked'
  if (/\b(cooked|boiled|steamed|broiled|grilled|simmered)\b/.test(d)) return 'cooked'
  return dataType === 'Branded' ? 'processed' : 'unknown'
}

const USDA_NUTRIENT_MAP: Record<string, string> = {
  '203': 'protein_100g', '1003': 'protein_100g',
  '204': 'fat_100g', '1004': 'fat_100g',
  '205': 'carbs_100g', '1005': 'carbs_100g',
  '291': 'fiber_100g', '1079': 'fiber_100g',
  '269': 'sugars_100g', '2000': 'sugars_100g',
  '307': 'sodium_mg_100g', '1093': 'sodium_mg_100g',
  '606': 'saturated_fat_100g', '1258': 'saturated_fat_100g',
}

const MICRO_MAP: Record<string, { key: string; name: string; unit: string }> = {
  '301': { key: 'calcium_mg', name: 'Cálcio', unit: 'mg' },
  '303': { key: 'iron_mg', name: 'Ferro', unit: 'mg' },
  '304': { key: 'magnesium_mg', name: 'Magnésio', unit: 'mg' },
  '306': { key: 'potassium_mg', name: 'Potássio', unit: 'mg' },
  '309': { key: 'zinc_mg', name: 'Zinco', unit: 'mg' },
  '401': { key: 'vitamin_c_mg', name: 'Vitamina C', unit: 'mg' },
  '320': { key: 'vitamin_a_rae_ug', name: 'Vitamina A (RAE)', unit: 'µg' },
  '324': { key: 'vitamin_d_ug', name: 'Vitamina D', unit: 'µg' },
  '418': { key: 'vitamin_b12_ug', name: 'Vitamina B12', unit: 'µg' },
  '417': { key: 'folate_ug', name: 'Folato', unit: 'µg' },
  '323': { key: 'vitamin_e_mg', name: 'Vitamina E', unit: 'mg' },
}

export interface UsdaMappedFood {
  externalId: string
  description: string
  dataType: string
  brand: string | null
  barcode: string | null
  publishedDate?: string | null
  payload: ExternalFoodPayload
}

/**
 * Tradução assistida de nomes do USDA FoodData Central (inglês) para português.
 * Dicionário por palavra: termos desconhecidos (marcas, nomes científicos) são preservados.
 * O nome original em inglês continua disponível em international_name.
 */
const USDA_PT_WORDS: Record<string, string> = {
  fish: 'peixe',
  fishes: 'peixes',
  seafood: 'frutos do mar',
  shellfish: 'frutos do mar',
  crustaceans: 'crustáceos',
  mollusks: 'moluscos',
  beef: 'carne bovina',
  pork: 'carne suína',
  chicken: 'frango',
  turkey: 'peru',
  lamb: 'cordeiro',
  veal: 'vitela',
  meat: 'carne',
  meats: 'carnes',
  poultry: 'aves',
  egg: 'ovo',
  eggs: 'ovos',
  whole: 'inteiro',
  milk: 'leite',
  cheese: 'queijo',
  cheeses: 'queijos',
  yogurt: 'iogurte',
  yoghurt: 'iogurte',
  cream: 'creme',
  butter: 'manteiga',
  margarine: 'margarina',
  fruit: 'fruta',
  fruits: 'frutas',
  vegetable: 'verdura',
  vegetables: 'verduras',
  legumes: 'leguminosas',
  legume: 'leguminosa',
  nuts: 'castanhas',
  nut: 'castanha',
  seeds: 'sementes',
  seed: 'semente',
  grain: 'grão',
  grains: 'cereais',
  cereal: 'cereal',
  cereals: 'cereais',
  bread: 'pão',
  breads: 'pães',
  rice: 'arroz',
  pasta: 'macarrão',
  noodles: 'macarrão',
  oat: 'aveia',
  oats: 'aveia',
  potato: 'batata',
  potatoes: 'batatas',
  bean: 'feijão',
  beans: 'feijão',
  lentil: 'lentilha',
  lentils: 'lentilha',
  chickpea: 'grão-de-bico',
  chickpeas: 'grão-de-bico',
  soybean: 'soja',
  soybeans: 'soja',
  soy: 'soja',
  tofu: 'tofu',
  oil: 'óleo',
  oils: 'óleos',
  sugar: 'açúcar',
  sugars: 'açúcares',
  honey: 'mel',
  flour: 'farinha',
  corn: 'milho',
  maize: 'milho',
  wheat: 'trigo',
  cassava: 'mandioca',
  tapioca: 'tapioca',
  quinoa: 'quinoa',
  barley: 'cevada',
  rye: 'centeio',
  beverage: 'bebida',
  beverages: 'bebidas',
  drink: 'bebida',
  drinks: 'bebidas',
  juice: 'suco',
  juices: 'sucos',
  coffee: 'café',
  tea: 'chá',
  water: 'água',
  soda: 'bicarbonato',
  beer: 'cerveja',
  wine: 'vinho',
  alcohol: 'álcool',
  alcoholic: 'alcoólica',
  snack: 'lanche',
  snacks: 'lanches',
  candy: 'doce',
  candies: 'doces',
  chocolate: 'chocolate',
  chocolates: 'chocolates',
  cookie: 'biscoito',
  cookies: 'biscoitos',
  biscuit: 'biscoito',
  biscuits: 'biscoitos',
  cracker: 'biscoito',
  crackers: 'biscoitos',
  cake: 'bolo',
  cakes: 'bolos',
  pie: 'torta',
  pies: 'tortas',
  pudding: 'pudim',
  puddings: 'pudins',
  soup: 'sopa',
  soups: 'sopas',
  sauce: 'molho',
  sauces: 'molhos',
  gravy: 'molho',
  salad: 'salada',
  salads: 'saladas',
  sandwich: 'sanduíche',
  sandwiches: 'sanduíches',
  pizza: 'pizza',
  pizzas: 'pizzas',
  burger: 'hambúrguer',
  burgers: 'hambúrgueres',
  hamburger: 'hambúrguer',
  hamburgers: 'hambúrgueres',
  hotdog: 'cachorro-quente',
  breakfast: 'café da manhã',
  lunch: 'almoço',
  dinner: 'jantar',
  meal: 'refeição',
  meals: 'refeições',
  dish: 'prato',
  dishes: 'pratos',
  food: 'alimento',
  foods: 'alimentos',
  formula: 'fórmula',
  infant: 'infantil',
  baby: 'bebê',
  babyfood: 'papinha',
  protein: 'proteína',
  supplement: 'suplemento',
  supplements: 'suplementos',
  powder: 'em pó',
  powdered: 'em pó',
  dried: 'seco',
  dehydrated: 'desidratado',
  freeze: 'congelado',
  frozen: 'congelado',
  canned: 'em conserva',
  fresh: 'fresco',
  raw: 'cru',
  cooked: 'cozido',
  roasted: 'assado',
  baked: 'assado',
  broiled: 'grelhado',
  grilled: 'grelhado',
  fried: 'frito',
  boiled: 'cozido',
  steamed: 'no vapor',
  braised: 'cozido',
  stewed: 'cozido',
  smoked: 'defumado',
  pickled: 'em conserva',
  salted: 'salgado',
  unsalted: 'sem sal',
  sweetened: 'adoçado',
  unsweetened: 'sem açúcar',
  lean: 'magro',
  fat: 'gordura',
  skin: 'pele',
  skinless: 'sem pele',
  boneless: 'sem osso',
  bone: 'osso',
  separable: 'separável',
  only: 'apenas',
  breast: 'peito',
  thigh: 'coxa',
  leg: 'sobrecoxa',
  wing: 'asa',
  wings: 'asas',
  drumstick: 'sobrecoxa',
  back: 'costas',
  neck: 'pescoço',
  liver: 'fígado',
  heart: 'coração',
  gizzard: 'moela',
  loin: 'lombo',
  tenderloin: 'filé mignon',
  rib: 'costela',
  ribs: 'costela',
  chuck: 'coxão',
  round: 'coxão',
  sirloin: 'alcatra',
  steak: 'bife',
  steaks: 'bifes',
  roast: 'assado',
  ground: 'moído',
  minced: 'moído',
  chop: 'bisteca',
  chops: 'bistecas',
  cutlet: 'bife',
  shoulder: 'paleta',
  ham: 'presunto',
  bacon: 'bacon',
  sausage: 'linguiça',
  sausages: 'linguiças',
  salami: 'salame',
  pepperoni: 'pepperoni',
  spareribs: 'costelinha',
  brisket: 'peito bovino',
  flank: 'fraldinha',
  plate: 'costela',
  shank: 'músculo',
  arm: 'paleta',
  pot: 'panela',
  salmon: 'salmão',
  tuna: 'atum',
  tilapia: 'tilápia',
  sardine: 'sardinha',
  sardines: 'sardinha',
  cod: 'bacalhau',
  hake: 'merluza',
  pollock: 'pescada',
  croaker: 'corvina',
  trout: 'truta',
  flounder: 'linguado',
  sole: 'linguado',
  flatfish: 'linguado',
  herring: 'arenque',
  anchovy: 'anchova',
  anchovies: 'anchova',
  mackerel: 'cavala',
  catfish: 'bagre',
  carp: 'carpa',
  pike: 'lúcio',
  mullet: 'tainha',
  halibut: 'alabote',
  haddock: 'hadoque',
  bass: 'robalo',
  snapper: 'cioba',
  grouper: 'garoupa',
  shark: 'tubarão',
  eel: 'enguia',
  octopus: 'polvo',
  squid: 'lula',
  shrimp: 'camarão',
  shrimps: 'camarão',
  prawn: 'camarão',
  crab: 'carne de caranguejo',
  lobster: 'lagosta',
  oyster: 'ostra',
  oysters: 'ostras',
  clam: 'marisco',
  clams: 'mariscos',
  mussel: 'mexilhão',
  mussels: 'mexilhões',
  scallop: 'vieira',
  scallops: 'vieiras',
  fishsticks: 'palitos de peixe',
  sticks: 'palitos',
  roe: 'ovas',
  caviar: 'caviar',
  atlantic: 'do Atlântico',
  pacific: 'do Pacífico',
  farmed: 'de cativeiro',
  wild: 'selvagem',
  alaska: 'do Alasca',
  rainbow: 'arco-íris',
  broilers: 'de corte',
  fryers: 'de corte',
  duck: 'pato',
  goose: 'ganso',
  apple: 'maçã',
  apples: 'maçã',
  banana: 'banana',
  bananas: 'banana',
  orange: 'laranja',
  oranges: 'laranja',
  lemon: 'limão',
  lemons: 'limão',
  lime: 'limão',
  limes: 'limão',
  pear: 'pera',
  pears: 'pera',
  peach: 'pêssego',
  peaches: 'pêssego',
  plum: 'ameixa',
  plums: 'ameixa',
  grape: 'uva',
  grapes: 'uva',
  strawberry: 'morango',
  strawberries: 'morango',
  mango: 'manga',
  mangos: 'manga',
  papaya: 'mamão',
  papayas: 'mamão',
  avocado: 'abacate',
  avocados: 'abacate',
  watermelon: 'melancia',
  melon: 'melão',
  melons: 'melão',
  cantaloupe: 'melão',
  pineapple: 'abacaxi',
  pineapples: 'abacaxi',
  guava: 'goiaba',
  guavas: 'goiaba',
  passion: 'maracujá',
  tangerine: 'tangerina',
  tangerines: 'tangerina',
  mandarin: 'tangerina',
  kiwifruit: 'kiwi',
  kiwi: 'kiwi',
  cherry: 'cereja',
  cherries: 'cereja',
  blueberry: 'mirtilo',
  blueberries: 'mirtilo',
  raspberry: 'framboesa',
  raspberries: 'framboesa',
  blackberry: 'amora',
  blackberries: 'amora',
  coconut: 'coco',
  coconuts: 'coco',
  fig: 'figo',
  figs: 'figo',
  date: 'tâmara',
  dates: 'tâmaras',
  pomegranate: 'romã',
  persimmon: 'caqui',
  grapefruit: 'toranja',
  cranberry: 'cranberry',
  apricot: 'damasco',
  nectarines: 'nectarina',
  nectarine: 'nectarina',
  cabbage: 'repolho',
  cucumber: 'pepino',
  cucumbers: 'pepino',
  pepper: 'pimenta',
  peppers: 'pimentões',
  onion: 'cebola',
  onions: 'cebola',
  garlic: 'alho',
  beet: 'beterraba',
  beets: 'beterraba',
  carrot: 'cenoura',
  carrots: 'cenoura',
  tomato: 'tomate',
  tomatoes: 'tomate',
  lettuce: 'alface',
  broccoli: 'brócolis',
  spinach: 'espinafre',
  cauliflower: 'couve-flor',
  eggplant: 'berinjela',
  pumpkins: 'abóbora',
  pumpkin: 'abóbora',
  squash: 'abóbora',
  zucchini: 'abobrinha',
  chayote: 'chuchu',
  okra: 'quiabo',
  celery: 'aipim',
  leek: 'alho-poró',
  kale: 'couve',
  collards: 'couve',
  chard: 'acelga',
  watercress: 'agrião',
  arugula: 'rúcula',
  mushroom: 'cogumelo',
  mushrooms: 'cogumelos',
  peas: 'ervilha',
  pea: 'ervilha',
  green: 'verde',
  snap: 'vagem',
  asparagus: 'aspargo',
  artichoke: 'alcachofra',
  radish: 'rabanete',
  turnip: 'nabo',
  yam: 'inhame',
  sweet: 'doce',
  sweetpotato: 'batata-doce',
  sprouts: 'broto',
  bamboo: 'bambu',
  hearts: 'corações',
  palm: 'palmito',
  olives: 'azeitona',
  olive: 'azeitona',
  pickles: 'picles',
  seaweed: 'alga',
  hominy: 'milho',
  succotash: 'milho com feijão',
  brown: 'integral',
  white: 'branco',
  long: 'longo',
  medium: 'médio',
  short: 'curto',
  glutinous: 'glutinoso',
  instant: 'instantâneo',
  enriched: 'enriquecido',
  unenriched: 'não enriquecido',
  regular: 'regular',
  quick: 'rápido',
  rolled: 'em flocos',
  flakes: 'flocos',
  bran: 'farelo',
  germ: 'gérmen',
  wholewheat: 'integral',
  spaghetti: 'espaguete',
  macaroni: 'macarrão',
  semolina: 'sêmola',
  couscous: 'cuscuz',
  bulgur: 'trigo para quibe',
  tortilla: 'tortilha',
  tortillas: 'tortilhas',
  cornmeal: 'fubá',
  polenta: 'polenta',
  grits: 'fubá',
  breadcrumbs: 'farinha de rosca',
  croutons: 'croutons',
  pancake: 'panqueca',
  pancakes: 'panquecas',
  waffle: 'waffle',
  waffles: 'waffles',
  bagel: 'bagel',
  croissant: 'croissant',
  muffin: 'muffin',
  muffins: 'muffins',
  donut: 'rosquinha',
  doughnut: 'rosquinha',
  toast: 'torrada',
  roll: 'pãozinho',
  rolls: 'pães',
  bun: 'pão',
  buns: 'pães',
  baguette: 'baguete',
  pita: 'pão sírio',
  naan: 'pão indiano',
  loaf: 'pão de forma',
  cheddar: 'cheddar',
  mozzarella: 'mozarela',
  parmesan: 'parmesão',
  ricotta: 'ricota',
  provolone: 'provolone',
  blue: 'azul',
  feta: 'feta',
  cottage: 'cottage',
  swiss: 'suíço',
  american: 'americano',
  processed: 'processado',
  skim: 'desnatado',
  lowfat: 'baixo teor de gordura',
  nonfat: 'desnatado',
  reduced: 'reduzido',
  low: 'baixo',
  sodium: 'sódio',
  sodiumfree: 'sem sódio',
  condensed: 'condensado',
  evaporated: 'evaporado',
  buttermilk: 'leite fermentado',
  whey: 'soro de leite',
  curd: 'coalhada',
  kefir: 'kefir',
  brewed: 'coado',
  espresso: 'espresso',
  decaffeinated: 'descafeinado',
  cola: 'cola',
  carbonated: 'gaseificado',
  lemonade: 'limonada',
  limeade: 'limonada',
  punch: 'ponche',
  cocktail: 'coquetel',
  nectar: 'néctar',
  mineral: 'mineral',
  spring: 'mineral',
  tap: 'torneira',
  bottled: 'engarrafada',
  almond: 'amêndoa',
  milkshake: 'milkshake',
  smoothie: 'vitamina',
  cocoa: 'cacau',
  malt: 'malte',
  ale: 'cerveja',
  lager: 'cerveja',
  red: 'tinto',
  table: 'de mesa',
  sparkling: 'espumante',
  dry: 'seco',
  salt: 'sal',
  black: 'preto',
  spice: 'tempero',
  spices: 'temperos',
  cinnamon: 'canela',
  vanilla: 'baunilha',
  nutmeg: 'noz-moscada',
  ginger: 'gengibre',
  clove: 'cravo',
  herbs: 'ervas',
  basil: 'manjericão',
  parsley: 'salsinha',
  chives: 'cebolinha',
  coriander: 'coentro',
  cumin: 'cominho',
  oregano: 'orégano',
  mustard: 'mostarda',
  ketchup: 'ketchup',
  mayonnaise: 'maionese',
  vinegar: 'vinagre',
  jam: 'geleia',
  jelly: 'geleia',
  marmalade: 'geleia',
  peanut: 'amendoim',
  walnut: 'noz',
  walnuts: 'nozes',
  cashew: 'castanha de caju',
  cashews: 'castanha de caju',
  pecan: 'noz-pecã',
  pecans: 'noz-pecã',
  pistachio: 'pistache',
  pistachios: 'pistache',
  hazelnut: 'avelã',
  hazelnuts: 'avelãs',
  sesame: 'gergelim',
  flaxseed: 'linhaça',
  sunflower: 'girassol',
  chia: 'chia',
  poppy: 'papoula',
  raisins: 'passas',
  raisin: 'passa',
  candied: 'cristalizado',
  syrup: 'xarope',
  molasses: 'melaço',
  caramel: 'caramelo',
  frosting: 'cobertura',
  icing: 'cobertura',
  glaze: 'cobertura',
  topping: 'cobertura',
  filling: 'recheio',
  stuffing: 'recheio',
  mix: 'mistura',
  mixture: 'mistura',
  blend: 'mistura',
  spread: 'pasta',
  dip: 'pasta',
  hummus: 'homus',
  salsa: 'molho',
  guacamole: 'guacamole',
  pesto: 'pesto',
  broth: 'caldo',
  stock: 'caldo',
  bouillon: 'caldo',
  stew: 'ensopado',
  chili: 'chili',
  curry: 'curry',
  stir: 'refogado',
  refried: 'refogado',
  burrito: 'burrito',
  taco: 'taco',
  tacos: 'tacos',
  nachos: 'nachos',
  chips: 'chips',
  crisps: 'chips',
  popcorn: 'pipoca',
  pretzels: 'pretzel',
  pretzel: 'pretzel',
  granola: 'granola',
  muesli: 'muesli',
  bars: 'barras',
  bar: 'barra',
  gum: 'chiclete',
  gelatin: 'gelatina',
  gelatins: 'gelatinas',
  custard: 'creme',
  ice: 'sorvete',
  sherbet: 'sorbet',
  sorbet: 'sorbet',
  dessert: 'sobremesa',
  desserts: 'sobremesas',
  sweetener: 'adoçante',
  aspartame: 'aspartame',
  saccharin: 'sacarina',
  sucralose: 'sucralose',
  stevia: 'estévia',
  fructose: 'frutose',
  glucose: 'glicose',
  dextrose: 'dextrose',
  lactose: 'lactose',
  maltose: 'maltose',
  starch: 'amido',
  cornstarch: 'amido de milho',
  yeast: 'levedura',
  baking: 'fermento',
  pectin: 'pectina',
  agar: 'ágar',
  carrageenan: 'carragenina',
  lecithin: 'lecitina',
  gluten: 'glúten',
  fiber: 'fibra',
  dietary: 'alimentar',
  total: 'total',
  including: 'incluindo',
  added: 'adicionado',
  trans: 'trans',
  saturated: 'saturada',
  monounsaturated: 'monoinsaturada',
  polyunsaturated: 'poli-insaturada',
  cholesterol: 'colesterol',
  calcium: 'cálcio',
  iron: 'ferro',
  magnesium: 'magnésio',
  phosphorus: 'fósforo',
  potassium: 'potássio',
  zinc: 'zinco',
  copper: 'cobre',
  manganese: 'manganês',
  selenium: 'selênio',
  vitamin: 'vitamina',
  vitamins: 'vitaminas',
  ascorbic: 'C',
  thiamin: 'B1',
  riboflavin: 'B2',
  niacin: 'B3',
  folate: 'folato',
  folic: 'fólico',
  cobalamin: 'B12',
  retinol: 'retinol',
  carotene: 'caroteno',
  lycopene: 'licopeno',
  lutein: 'luteína',
  caffeine: 'cafeína',
  theobromine: 'teobromina',
  ethyl: 'etílico',
  energy: 'energia',
  kcal: 'kcal',
  kj: 'kJ',
  per: 'por',
  serving: 'porção',
  cup: 'xícara',
  tablespoon: 'colher de sopa',
  teaspoon: 'colher de chá',
  oz: 'oz',
  gram: 'grama',
  grams: 'gramas',
  pound: 'libra',
  pounds: 'libras',
  piece: 'pedaço',
  pieces: 'pedaços',
  slice: 'fatia',
  slices: 'fatias',
  large: 'grande',
  small: 'pequeno',
  extra: 'extra',
  jumbo: 'gigante',
  miniature: 'miniatura',
  mini: 'mini',
  kids: 'infantil',
  children: 'infantil',
  toddler: 'infantil',
  school: 'escolar',
  fast: 'rápido',
  fastfood: 'fast food',
  restaurant: 'restaurante',
  prepared: 'preparado',
  homemade: 'caseiro',
  commercial: 'industrializado',
  commercially: 'industrializado',
  ready: 'pronto',
  to: 'para',
  eat: 'comer',
  served: 'servido',
  heated: 'aquecido',
  microwave: 'micro-ondas',
  oven: 'forno',
  pan: 'frigideira',
  poached: 'pochê',
  scrambled: 'mexido',
  omelet: 'omelete',
  omelette: 'omelete',
  hard: 'duro',
  soft: 'mole',
  yolk: 'gema',
  albumen: 'clara',
  substitute: 'substituto',
  imitation: 'imitação',
  flavor: 'sabor',
  flavored: 'saborizado',
  plain: 'natural',
  original: 'original',
  classic: 'clássico',
  traditional: 'tradicional',
  light: 'light',
  lite: 'light',
  fatfree: 'sem gordura',
  sugarfree: 'sem açúcar',
  no: 'sem',
  non: 'não',
  free: 'livre',
  style: 'estilo',
  type: 'tipo',
  kind: 'tipo',
  brand: 'marca',
  generic: 'genérico',
  average: 'médio',
  all: 'todos',
  varieties: 'variedades',
  variety: 'variedade',
  mixed: 'misto',
  assorted: 'variado',
  other: 'outros',
  others: 'outros',
  unknown: 'desconhecido',
  not: 'não',
  specified: 'especificado',
  includes: 'inclui',
  a: '',
  an: '',
  of: 'de',
  in: 'em',
  with: 'com',
  without: 'sem',
  and: 'e',
  or: 'ou',
  on: 'em',
  from: 'de',
  the: '',
  for: 'para',
  by: 'por',
  as: 'como',
  at: 'em',
  into: 'em',
  over: 'sobre',
  under: 'sob',
  between: 'entre',
  up: 'até',
  about: 'aproximadamente',
  approx: 'aprox.',
}

export function translateUsdaNameToPt(desc: string): string {
  const raw = String(desc || '').trim()
  if (!raw) return raw
  // não traduz se já parecer português (descrições do seed curado)
  if (/[ãõçáéíóúâêô]/.test(raw) && !/\b(the|and|with|cooked|raw|fried)\b/i.test(raw)) return raw
  let out = raw.replace(/[A-Za-z][A-Za-z'\-]*/g, (w) => {
    const key = w.toLowerCase()
    if (!(key in USDA_PT_WORDS)) return w
    const rep = USDA_PT_WORDS[key]
    if (!rep) return ''
    return w[0] === w[0].toUpperCase() ? rep.charAt(0).toUpperCase() + rep.slice(1) : rep
  })
  out = out.replace(/\s+,/g, ',').replace(/,\s*,+/g, ',').replace(/\s{2,}/g, ' ').replace(/\s+([,.;:])/g, '$1').replace(/^[,\s]+|[,\s]+$/g, '').trim()
  // remove vírgulas duplicadas de forma limpa
  out = out.replace(/(,\s*){2,}/g, ', ')
  return out || raw
}

export function mapUsdaFoodToPayload(f: any): UsdaMappedFood {
  const nut: Record<string, number | null> = {}
  let kjEnergy: number | null = null
  const minerals: Record<string, number> = {}
  const vitamins: Record<string, number> = {}
  const extraNutrients: { code: string; name: string; amount: number; unit: string }[] = []

  for (const n of f.foodNutrients || []) {
    const num = String(n.nutrientNumber ?? '')
    const nid = n.nutrientId
    const amt = typeof n.value === 'number' ? n.value : typeof n.amount === 'number' ? n.amount : null
    if (amt === null || !Number.isFinite(amt)) continue
    const unit = String(n.unitName || '').toUpperCase()

    // Energia: nutrientId 1008 / number 208 (kcal), ou 2047 (kcal), nunca misturar kJ com kcal
    if (num === '208' || nid === 1008 || (num === '2047' && unit === 'KCAL')) {
      if (unit !== 'KJ' && nut.calories_100g === undefined) nut.calories_100g = Math.round(amt * 10) / 10
      continue
    }
    if ((num === '2048' || nid === 1062) && unit === 'KJ' && kjEnergy === null) {
      kjEnergy = amt
      continue
    }

    const key = USDA_NUTRIENT_MAP[num] || (nid ? USDA_NUTRIENT_MAP[String(nid - 1000 + 200)] : undefined)
    const resolvedKey = key || (String(nid) === '1003' ? 'protein_100g' : String(nid) === '1004' ? 'fat_100g' : String(nid) === '1005' ? 'carbs_100g' : String(nid) === '1079' ? 'fiber_100g' : String(nid) === '1093' ? 'sodium_mg_100g' : undefined)
    if (resolvedKey && nut[resolvedKey] === undefined) {
      let v = amt
      if (resolvedKey === 'sodium_mg_100g' && unit === 'G') v = amt * 1000
      nut[resolvedKey] = Math.round(v * 100) / 100
      continue
    }
    const micro = MICRO_MAP[num] || MICRO_MAP[String(nid === 1087 ? '301' : nid === 1089 ? '303' : nid === 1090 ? '304' : nid === 1092 ? '306' : '')]
    if (micro && Number.isFinite(amt)) {
      if (micro.unit === 'µg' || micro.name.includes('Vitamina')) {
        vitamins[micro.name] = Math.round(amt * 100) / 100
      } else {
        minerals[micro.name] = Math.round(amt * 100) / 100
      }
      extraNutrients.push({ code: num || micro.key, name: micro.name, amount: Math.round(amt * 100) / 100, unit: micro.unit })
    }
  }

  if (nut.calories_100g === undefined || nut.calories_100g === null) {
    if (kjEnergy !== null) nut.calories_100g = Math.round(kJToKcal(kjEnergy) * 10) / 10
    else {
      const p = nut.protein_100g ?? 0
      const c = nut.carbs_100g ?? 0
      const g = nut.fat_100g ?? 0
      nut.calories_100g = p || c || g ? Math.round((p * 4 + c * 4 + g * 9) * 10) / 10 : null
    }
  }

  const desc = f.description || 'Alimento USDA'
  const dataType = f.dataType || 'Foundation'
  const prep = detectUsdaPrepState(desc, dataType)
  const barcode = f.gtinUpc ? String(f.gtinUpc).replace(/\D/g, '') : null

  // Porções oficiais FDC
  const portions: { label: string; weight_g: number }[] = []
  if (Array.isArray(f.foodPortions)) {
    for (const p of f.foodPortions) {
      if (p && typeof p.gramWeight === 'number' && p.gramWeight > 0 && p.gramWeight < 2000) {
        const amt = p.amount ? `${p.amount} ` : ''
        const label = `${amt}${p.modifier || p.portionDescription || p.measureUnit?.name || 'porção'}`.trim()
        portions.push({ label, weight_g: Math.round(p.gramWeight * 10) / 10 })
      }
    }
  }
  if (!portions.length && f.householdServingFullText && f.servingSize && f.servingSizeUnit === 'g') {
    portions.push({ label: f.householdServingFullText, weight_g: Number(f.servingSize) })
  }
  const uniquePortions = portions.filter((p, i, arr) => arr.findIndex((x) => x.weight_g === p.weight_g) === i).slice(0, 8)

  const category = mapUsdaCategory(desc, f.foodCategory?.description || f.wweiaFoodCategory?.wweiaFoodCategoryDescription || '')

  const payload: ExternalFoodPayload = {
    sourceCode: 'USDA',
    externalId: String(f.fdcId),
    name: translateUsdaNameToPt(desc), // nome em português (tradução assistida)
    internationalName: desc, // descrição original em inglês
    category,
    brand: f.brandName || f.brandOwner || null,
    barcode,
    calories_100g: nut.calories_100g ?? null,
    protein_100g: nut.protein_100g ?? null,
    carbs_100g: nut.carbs_100g ?? null,
    fat_100g: nut.fat_100g ?? null,
    saturated_fat_100g: nut.saturated_fat_100g ?? null,
    fiber_100g: nut.fiber_100g ?? null,
    sugars_100g: nut.sugars_100g ?? null,
    sodium_mg_100g: nut.sodium_mg_100g ?? null,
    vitamins: Object.keys(vitamins).length ? vitamins : null,
    minerals: Object.keys(minerals).length ? minerals : null,
    serving_size_g: f.servingSize && f.servingSizeUnit === 'g' ? Number(f.servingSize) : uniquePortions[0]?.weight_g ?? 100,
    serving_label: f.householdServingFullText || (uniquePortions[0]?.label ?? '100 g'),
    prep_state: prep,
    country: 'US',
    budget_tier: category === 'meats' || category === 'fish' ? 'medium' : 'medium',
    image_url: null,
    reference_label: `USDA ${dataType} FDC ${f.fdcId}`,
    portions: uniquePortions,
    extraNutrients,
  }
  return {
    externalId: String(f.fdcId),
    description: desc,
    dataType,
    brand: payload.brand ?? null,
    barcode,
    publishedDate: f.publishedDate || null,
    payload,
  }
}

export function mapUsdaCategory(desc: string, catDesc: string): string {
  const t = `${desc} ${catDesc}`.toLowerCase()
  if (t.includes('chicken') || t.includes('turkey')) return 'poultry'
  if (t.includes('beef') || t.includes('pork') || t.includes('veal') || t.includes('lamb')) return 'meats'
  if (t.includes('shrimp') || t.includes('crab') || t.includes('crustacean') || t.includes('lobster')) return 'seafood'
  if (t.includes('salmon') || t.includes('fish') || t.includes('tuna') || t.includes('tilapia')) return 'fish'
  if (t.includes('egg')) return 'eggs'
  if (t.includes('milk') || t.includes('cheese') || t.includes('yogurt')) return 'dairy'
  if (t.includes('bread') || t.includes('rice') || t.includes('pasta') || t.includes('oat') || t.includes('cereal') || t.includes('potato') || t.includes('cassava')) return 'grains'
  if (t.includes('bean') || t.includes('lentil') || t.includes('chickpea') || t.includes('legume') || t.includes('tofu') || t.includes('soy')) return 'legumes'
  if (t.includes('nut') || t.includes('almond') || t.includes('walnut') || t.includes('peanut')) return 'nuts'
  if (t.includes('oil') || t.includes('butter')) return 'oils_fats'
  if (t.includes('fruit') || t.includes('banana') || t.includes('apple') || t.includes('orange')) return 'fruits'
  if (t.includes('vegetable') || t.includes('broccoli') || t.includes('carrot') || t.includes('spinach') || t.includes('lettuce')) return 'vegetables'
  if (t.includes('protein') || t.includes('supplement') || t.includes('whey')) return 'supplements'
  if (t.includes('coffee') || t.includes('juice') || t.includes('beverage') || t.includes('drink')) return 'beverages'
  return 'other'
}

export function getUsdaApiKey(): string {
  return process.env.USDA_API_KEY || 'DEMO_KEY'
}

export async function searchUsdaFoods(query: string, options?: { pageSize?: number; persist?: boolean; forceRefresh?: boolean; dataTypes?: string[] }): Promise<{
  items: FoodItem[]
  totalHits: number
  translatedQuery: string
  fromCache: boolean
}> {
  const pageSize = Math.min(Math.max(options?.pageSize ?? 15, 1), 40)
  const translated = translateFoodQueryToEnglish(query)
  const dataTypes = options?.dataTypes ?? ['Foundation', 'SR Legacy', 'Survey (FNDDS)']
  const cacheKey = `usda:search:v3:${normalizeText(translated)}:${pageSize}:${dataTypes.join(',')}`

  if (!options?.forceRefresh) {
    const cached = await getCached<{ items: any[]; totalHits: number }>(cacheKey)
    if (cached) {
      const items = (await Promise.all(cached.items.map((id) => findFoodById(id, 0)))).filter(Boolean) as FoodItem[]
      if (items.length) {
        return { items, totalHits: cached.totalHits, translatedQuery: translated, fromCache: true }
      }
    }
  }

  const started = Date.now()
  try {
    const key = getUsdaApiKey()
    const res = await fetchWithRetry(`https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: translated, pageSize, dataType: dataTypes }),
      timeoutMs: 12000,
    }, 2)

    if (res.status === 429) {
      await logSync({ source: 'USDA', operation: 'search', query, status: 'rate_limited', errorMessage: 'HTTP 429 DEMO_KEY rate limit', durationMs: Date.now() - started })
      throw new IntegrationError(
        'Limite de requisições da USDA (429) atingido para a chave DEMO_KEY pública. Os resultados já em cache continuam disponíveis. Para 1.000 req/h gratuitas, gere sua chave em https://fdc.nal.usda.gov/api-key-signup.html e configure USDA_API_KEY no arquivo .env.local.',
        429,
        'USDA_RATE_LIMITED',
      )
    }
    if (!res.ok) {
      await logSync({ source: 'USDA', operation: 'search', query, status: 'error', errorMessage: `HTTP ${res.status}`, durationMs: Date.now() - started })
      throw new IntegrationError(`A API da USDA retornou erro HTTP ${res.status}. Tente novamente em instantes.`, 502, 'USDA_UPSTREAM_ERROR')
    }

    const json = await res.json()
    const foods = Array.isArray(json.foods) ? json.foods : []
    const ids: number[] = []
    for (const f of foods) {
      if (!f.fdcId || !f.description) continue
      const mapped = mapUsdaFoodToPayload(f)
      if (mapped.payload.calories_100g === null) continue
      const { id } = await upsertFoodRecord(mapped.payload)
      ids.push(id)
    }

    await logSync({ source: 'USDA', operation: 'search', query: `${query} -> ${translated}`, status: 'ok', itemsSynced: ids.length, durationMs: Date.now() - started })
    await setCache(cacheKey, { items: ids, totalHits: json.totalHits || ids.length }, 24 * 3600)

    const items = (await Promise.all(ids.map((id) => findFoodById(id, 0)))).filter(Boolean) as FoodItem[]
    // Ordenar genéricos Foundation/SR antes de Branded
    items.sort((a, b) => {
      const ra = String(a.reference_label || '').includes('Branded') ? 1 : 0
      const rb = String(b.reference_label || '').includes('Branded') ? 1 : 0
      return ra - rb
    })
    return { items, totalHits: json.totalHits || items.length, translatedQuery: translated, fromCache: false }
  } catch (err) {
    if (!(err instanceof IntegrationError)) {
      await logSync({ source: 'USDA', operation: 'search', query, status: 'error', errorMessage: String(err).slice(0, 200), durationMs: Date.now() - started })
      throw new IntegrationError('Não foi possível consultar a USDA FoodData Central agora. Use a busca local ou Open Food Facts.', 502, 'USDA_NETWORK_ERROR')
    }
    throw err
  }
}
