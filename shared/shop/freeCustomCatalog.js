import { SHOP_CATALOG, getItem } from './catalog.js';

// Display-first category order for the free Customize studio:
// Backgrounds (+ custom upload) first, then Glows, Pins, Emotes (no paid passes).
export const FREE_CATEGORY_ORDER = ['background', 'glow', 'marker', 'emote'];

const BASE_BACKGROUNDS = SHOP_CATALOG.filter((item) => item.type === 'background');
const BASE_MARKERS = SHOP_CATALOG.filter((item) => item.type === 'marker');
const BASE_GLOWS = SHOP_CATALOG.filter((item) => item.type === 'glow');
const BASE_EMOTES = SHOP_CATALOG.filter((item) => item.type === 'emote');

// Additional scenic worlds shipped under public/backgrounds/*.webp (excluding
// paths already curated in BASE_BACKGROUNDS and the duplicate bg-sanfrancisco.webp).
const EXTRA_BACKGROUND_DEFS = [
  ['amsterdam', 'Amsterdam', 'nl'],
  ['athens', 'Athens', 'gr'],
  ['auckland', 'Auckland', 'nz'],
  ['bamberg', 'Bamberg', 'de'],
  ['bangkok', 'Bangkok', 'th'],
  ['barcelona', 'Barcelona', 'es'],
  ['berlin', 'Berlin', 'de'],
  ['bruges', 'Bruges', 'be'],
  ['brussels', 'Brussels', 'be'],
  ['budapest', 'Budapest', 'hu'],
  ['buenosaires', 'Buenos Aires', 'ar'],
  ['cairo', 'Cairo', 'eg'],
  ['capetown', 'Cape Town', 'za'],
  ['chicago', 'Chicago', 'us'],
  ['copenhagen', 'Copenhagen', 'dk'],
  ['cusco', 'Cusco', 'pe'],
  ['dubai', 'Dubai', 'ae'],
  ['dublin', 'Dublin', 'ie'],
  ['dubrovnik', 'Dubrovnik', 'hr'],
  ['edinburgh', 'Edinburgh', 'gb'],
  ['florence', 'Florence', 'it'],
  ['hanoi', 'Hanoi', 'vn'],
  ['havana', 'Havana', 'cu'],
  ['helsinki', 'Helsinki', 'fi'],
  ['hongkong', 'Hong Kong', 'hk'],
  ['istanbul', 'Istanbul', 'tr'],
  ['jaipur', 'Jaipur', 'in'],
  ['krakow', 'Krakow', 'pl'],
  ['kualalumpur', 'Kuala Lumpur', 'my'],
  ['kyoto', 'Kyoto', 'jp'],
  ['lisbon', 'Lisbon', 'pt'],
  ['luxembourg', 'Luxembourg', 'lu'],
  ['madrid', 'Madrid', 'es'],
  ['marrakesh', 'Marrakesh', 'ma'],
  ['melbourne', 'Melbourne', 'au'],
  ['mexicocity', 'Mexico City', 'mx'],
  ['milan', 'Milan', 'it'],
  ['montreal', 'Montreal', 'ca'],
  ['moscow', 'Moscow', 'ru'],
  ['munich', 'Munich', 'de'],
  ['neworleans', 'New Orleans', 'us'],
  ['osaka', 'Osaka', 'jp'],
  ['oslo', 'Oslo', 'no'],
  ['porto', 'Porto', 'pt'],
  ['quebec', 'Quebec', 'ca'],
  ['reykjavik', 'Reykjavik', 'is'],
  ['riga', 'Riga', 'lv'],
  ['santiago', 'Santiago', 'cl'],
  ['seville', 'Seville', 'es'],
  ['shanghai', 'Shanghai', 'cn'],
  ['stockholm', 'Stockholm', 'se'],
  ['strasbourg', 'Strasbourg', 'fr'],
  ['sydney', 'Sydney', 'au'],
  ['taipei', 'Taipei', 'tw'],
  ['tallinn', 'Tallinn', 'ee'],
  ['tbilisi', 'Tbilisi', 'ge'],
  ['toronto', 'Toronto', 'ca'],
  ['venice', 'Venice', 'it'],
  ['vienna', 'Vienna', 'at'],
  ['warsaw', 'Warsaw', 'pl'],
  ['zurich', 'Zurich', 'ch'],
].map(([slug, name, cc]) => ({
  sku: `bg_${slug}`,
  type: 'background',
  name,
  cc,
  path: `/backgrounds/bg-${slug}.webp`,
  price: 0,
  free: true,
  platforms: ['web', 'mobile'],
}));

export const EXTRA_FREE_GLOWS = [
  { sku: 'glow_emerald', name: 'Emerald', glowDark: '#22C55E', glowLight: '#16A34A' },
  { sku: 'glow_ocean',   name: 'Ocean',   glowDark: '#38BDF8', glowLight: '#0284C7' },
  { sku: 'glow_aurora',  name: 'Aurora',  glowDark: '#34D399', glowLight: '#059669' },
  { sku: 'glow_arctic',  name: 'Arctic',  glowDark: '#7DD3FC', glowLight: '#0369A1' },
  { sku: 'glow_solar',   name: 'Solar',   glowDark: '#FACC15', glowLight: '#CA8A04' },
  { sku: 'glow_crimson', name: 'Crimson', glowDark: '#FB7185', glowLight: '#E11D48' },
].map((g) => ({
  ...g,
  type: 'glow',
  price: 0,
  free: true,
  animated: false,
  platforms: ['web', 'mobile'],
}));

export const ALL_BACKGROUNDS = [
  ...BASE_BACKGROUNDS.map((item) => ({ ...item, price: 0, free: true })),
  ...EXTRA_BACKGROUND_DEFS,
];

export const ALL_GLOWS = [
  ...EXTRA_FREE_GLOWS,
  ...BASE_GLOWS.map((item) => ({ ...item, price: 0, free: true })),
];

export const FREE_SHOP_ITEMS = [
  ...ALL_BACKGROUNDS,
  ...ALL_GLOWS,
  ...BASE_MARKERS.map((item) => ({ ...item, price: 0, free: true })),
  ...BASE_EMOTES.map((item) => ({ ...item, price: 0, free: true })),
];

const FREE_BY_SKU = new Map(FREE_SHOP_ITEMS.map((item) => [item.sku, item]));

export function getFreeItem(sku) {
  return FREE_BY_SKU.get(sku) ?? getItem(sku) ?? null;
}
