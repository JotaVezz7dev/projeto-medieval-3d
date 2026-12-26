// Fonte única de definição para todos os itens e receitas de crafting da Fase 3.

export const RESOURCE_ITEM_IDS = ['wood', 'stone', 'stick', 'fiber', 'berry'];
export const TOOL_ITEM_IDS = ['stone_axe', 'stone_pickaxe', 'torch'];

const ICONS = {
  wood: `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M5 12.5C5 10.6 6.7 9 8.8 9H23.2C25.3 9 27 10.6 27 12.5V19.5C27 21.4 25.3 23 23.2 23H8.8C6.7 23 5 21.4 5 19.5V12.5Z" fill="#7A4C29" stroke="#3B210E" stroke-width="1.6"/>
    <ellipse cx="9.2" cy="16" rx="3.8" ry="6.2" fill="#C99762" stroke="#3B210E" stroke-width="1.5"/>
    <ellipse cx="9.2" cy="16" rx="1.9" ry="3.2" stroke="#8C5B32" stroke-width="1.2"/>
    <path d="M14.5 13H24M13.5 17H22.5M15.5 20.2H23.5" stroke="#4D2D15" stroke-width="1.4" stroke-linecap="round"/>
  </svg>`,
  stone: `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M7.5 22L5.5 15L11.5 7.5L21 8L26.5 14.5L24.5 22.5L15.5 24.5L7.5 22Z" fill="#8C9399" stroke="#363C42" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M11.5 7.5L14 14L21 8" fill="#B2B9BF"/>
    <path d="M14 14L26.5 14.5L24.5 22.5L15.5 24.5L14 14Z" fill="#6E757B" opacity="0.65"/>
    <path d="M5.5 15L14 14L15.5 24.5" stroke="#4C5359" stroke-width="1.2" stroke-linejoin="round"/>
  </svg>`,
  stick: `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M6.5 25.5L25 7" stroke="#3B210E" stroke-width="5.6" stroke-linecap="round"/>
    <path d="M6.5 25.5L25 7" stroke="#A67040" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M15.5 16.5L11 9.5" stroke="#3B210E" stroke-width="4" stroke-linecap="round"/>
    <path d="M15.5 16.5L11 9.5" stroke="#8C5B32" stroke-width="2" stroke-linecap="round"/>
    <path d="M19.5 12.5L24 14.5" stroke="#3B210E" stroke-width="3.4" stroke-linecap="round"/>
    <path d="M19.5 12.5L24 14.5" stroke="#B5804E" stroke-width="1.6" stroke-linecap="round"/>
  </svg>`,
  fiber: `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M8 25C10 18 11 12 8.5 7M16 26C16.5 19 16.5 12 16 6M24 25C22 18 21 12 23.5 7" stroke="#4C9B3E" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M8.5 19C12 15.5 20 15.5 23.5 19" stroke="#78C257" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M9 14C13 17 19 17 23 14" stroke="#A4DC73" stroke-width="1.8" stroke-linecap="round"/>
    <ellipse cx="16" cy="17.2" rx="8.2" ry="2.2" fill="#8C6239" stroke="#422911" stroke-width="1.2"/>
  </svg>`,
  berry: `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M16 11C16 7.5 19.5 6 22.5 6.5C21.5 9.5 19 11 16 11Z" fill="#5DA843" stroke="#284E1D" stroke-width="1.2"/>
    <path d="M15.8 11C14.8 8 12.2 6.5 9.5 7C10.5 9.8 13 11 15.8 11Z" fill="#77C154" stroke="#284E1D" stroke-width="1.2"/>
    <circle cx="11.5" cy="18.5" r="5" fill="#C93B4E" stroke="#5E1622" stroke-width="1.5"/>
    <circle cx="20.5" cy="18.5" r="5" fill="#B53042" stroke="#5E1622" stroke-width="1.5"/>
    <circle cx="16" cy="21.5" r="5.2" fill="#DE4559" stroke="#5E1622" stroke-width="1.5"/>
    <circle cx="14.2" cy="19.6" r="1.4" fill="#FFA8B3"/>
    <circle cx="10" cy="16.8" r="1.1" fill="#FF9AA8"/>
  </svg>`,
  stone_axe: `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M7 25.5L22.5 10" stroke="#3B210E" stroke-width="5.2" stroke-linecap="round"/>
    <path d="M7 25.5L22.5 10" stroke="#9B673B" stroke-width="2.8" stroke-linecap="round"/>
    <path d="M15.5 6.5C19 5.5 23.8 7 26.2 10.5C27 12.6 25.8 15.4 23.8 17.6L19 14L14.5 9.5L15.5 6.5Z" fill="#9DA4AA" stroke="#343A40" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M21 7.6C23.5 8.5 25.4 10.2 26.2 12.5C25.2 14.5 24.4 16 23.2 17" stroke="#CFD5DA" stroke-width="1.4" stroke-linecap="round"/>
    <path d="M17.2 10.5L21 14.3M15.8 12.1L19.5 15.8" stroke="#6F9E4A" stroke-width="1.6" stroke-linecap="round"/>
  </svg>`,
  stone_pickaxe: `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M7.5 25.5L21 12" stroke="#3B210E" stroke-width="5" stroke-linecap="round"/>
    <path d="M7.5 25.5L21 12" stroke="#9B673B" stroke-width="2.7" stroke-linecap="round"/>
    <path d="M9.5 8.5C14.5 5 21.5 6.2 25.8 10.5C27 13.4 26.4 18 24.5 21.5L21.6 16.5C22.2 13.6 21.5 11.4 19.6 10.2C17.2 8.7 13.8 8.6 9.5 8.5Z" fill="#9BA2A8" stroke="#343A40" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M13 7.8C17.5 7 21.5 8.2 24.2 11.2" stroke="#CFD5DA" stroke-width="1.4" stroke-linecap="round"/>
    <path d="M17.8 11L21.4 14.6" stroke="#6F9E4A" stroke-width="2" stroke-linecap="round"/>
  </svg>`,
  torch: `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M10.5 26.5L18.5 14" stroke="#3B210E" stroke-width="5.2" stroke-linecap="round"/>
    <path d="M10.5 26.5L18.5 14" stroke="#8F5D33" stroke-width="2.8" stroke-linecap="round"/>
    <path d="M15.8 14.8L20.8 11.8L22.5 14.5L17.5 17.5Z" fill="#5E4028" stroke="#2D1B0E" stroke-width="1.2"/>
    <path d="M21 4.5C24.5 7.5 26 10.8 24 13.8C22.5 15.8 19.3 16 17.8 14C16.2 11.8 17.5 8.2 21 4.5Z" fill="#FF7E26" stroke="#9B3008" stroke-width="1.4"/>
    <path d="M20.8 8C22.6 9.8 23.2 11.7 22 13.2C21.2 14.2 19.6 14.2 19 13C18.3 11.6 19 9.8 20.8 8Z" fill="#FFE66D"/>
  </svg>`,
  campfire_kit: `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <ellipse cx="16" cy="23.5" rx="10.5" ry="3.6" fill="#6F767D" stroke="#343A40" stroke-width="1.5"/>
    <path d="M8.5 21.5L23.5 17.5M23.5 21.5L8.5 17.5" stroke="#4D2D15" stroke-width="4" stroke-linecap="round"/>
    <path d="M8.5 21.5L23.5 17.5M23.5 21.5L8.5 17.5" stroke="#9C6839" stroke-width="2" stroke-linecap="round"/>
    <path d="M16 5.5C20 9.2 21.4 12.8 19.6 16C18.3 18.2 13.7 18.2 12.4 16C10.6 12.8 12 9.2 16 5.5Z" fill="#FF8429" stroke="#9B3008" stroke-width="1.4"/>
    <path d="M16 10.2C17.8 12.2 18.2 14 17.2 15.5C16.5 16.5 15.5 16.5 14.8 15.5C13.8 14 14.2 12.2 16 10.2Z" fill="#FFE873"/>
  </svg>`,
};

export const ITEMS = {
  wood: {
    id: 'wood',
    name: 'Madeira',
    category: 'resource',
    stackable: true,
    maxStack: 99,
    equipable: false,
    icon: ICONS.wood,
    description: 'Tora firme de árvore. Essencial para tochas e fogueiras.',
  },
  stone: {
    id: 'stone',
    name: 'Pedra',
    category: 'resource',
    stackable: true,
    maxStack: 99,
    equipable: false,
    icon: ICONS.stone,
    description: 'Rocha resistente usada para ferramentas e fogueiras.',
  },
  stick: {
    id: 'stick',
    name: 'Graveto',
    category: 'resource',
    stackable: true,
    maxStack: 99,
    equipable: false,
    icon: ICONS.stick,
    description: 'Ramo seco leve. Serve como cabo de ferramentas e tochas.',
  },
  fiber: {
    id: 'fiber',
    name: 'Fibra',
    category: 'resource',
    stackable: true,
    maxStack: 99,
    equipable: false,
    icon: ICONS.fiber,
    description: 'Cipó vegetal usado para amarrar lâminas e pavios.',
  },
  berry: {
    id: 'berry',
    name: 'Frutinhas',
    category: 'consumable',
    stackable: true,
    maxStack: 99,
    equipable: false,
    icon: ICONS.berry,
    description: 'Frutas silvestres colhidas em arbustos.',
  },
  stone_axe: {
    id: 'stone_axe',
    name: 'Machado de Pedra',
    category: 'tool',
    stackable: false,
    maxStack: 1,
    equipable: true,
    toolType: 'axe',
    damageMultipliers: {
      tree: 3.5,
      rock: 1.0,
    },
    icon: ICONS.stone_axe,
    description: 'Corta árvores muito mais rápido (3.5× dano).',
  },
  stone_pickaxe: {
    id: 'stone_pickaxe',
    name: 'Picareta de Pedra',
    category: 'tool',
    stackable: false,
    maxStack: 1,
    equipable: true,
    toolType: 'pickaxe',
    damageMultipliers: {
      rock: 3.5,
      tree: 1.0,
    },
    icon: ICONS.stone_pickaxe,
    description: 'Minera rochas muito mais rápido (3.5× dano).',
  },
  torch: {
    id: 'torch',
    name: 'Tocha',
    category: 'tool',
    stackable: false,
    maxStack: 1,
    equipable: true,
    toolType: 'torch',
    icon: ICONS.torch,
    description: 'Ilumina o caminho, árvores e grama ao redor durante a noite.',
  },
  campfire_kit: {
    id: 'campfire_kit',
    name: 'Kit de Fogueira',
    category: 'placeable',
    stackable: true,
    maxStack: 10,
    equipable: false,
    icon: ICONS.campfire_kit,
    description: 'Conjunto pronto para montar uma fogueira (posicionamento na Fase 4).',
  },
};

export const ITEM_LIST = Object.values(ITEMS);

export const RECIPES = [
  {
    id: 'stone_axe',
    output: { itemId: 'stone_axe', count: 1 },
    ingredients: [
      { itemId: 'stick', count: 2 },
      { itemId: 'stone', count: 2 },
      { itemId: 'fiber', count: 2 },
    ],
  },
  {
    id: 'stone_pickaxe',
    output: { itemId: 'stone_pickaxe', count: 1 },
    ingredients: [
      { itemId: 'stick', count: 2 },
      { itemId: 'stone', count: 3 },
      { itemId: 'fiber', count: 2 },
    ],
  },
  {
    id: 'torch',
    output: { itemId: 'torch', count: 1 },
    ingredients: [
      { itemId: 'stick', count: 2 },
      { itemId: 'fiber', count: 2 },
      { itemId: 'wood', count: 1 },
    ],
  },
  {
    id: 'campfire_kit',
    output: { itemId: 'campfire_kit', count: 1 },
    ingredients: [
      { itemId: 'wood', count: 4 },
      { itemId: 'stone', count: 3 },
    ],
  },
];

export function getItem(id) {
  return ITEMS[id] || null;
}

export function getRecipe(id) {
  return RECIPES.find((recipe) => recipe.id === id) || null;
}
