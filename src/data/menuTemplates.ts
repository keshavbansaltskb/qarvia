import type { BusinessType, DietaryTag, MenuItem } from '../types';

interface TemplateDish {
  name: string;
  description: string;
  price: number;
  category: string;
  dietary: DietaryTag[];
  prepMinutes: number;
  calories?: number;
}

interface BusinessTypeMeta {
  id: BusinessType;
  label: string;
  short: string;
  description: string;
  cuisineType: string;
  tagline: string;
  accentColor: string;
}

export const BUSINESS_TYPES: BusinessTypeMeta[] = [
  {
    id: 'cafe',
    label: 'Café & Bakery',
    short: 'Café',
    description: 'Coffee, brunch, pastries and all-day bites',
    cuisineType: 'Café & Bakery',
    tagline: 'Small-batch coffee, fresh bakes & all-day brunch',
    accentColor: '#047857',
  },
  {
    id: 'restaurant',
    label: 'Restaurant',
    short: 'Restaurant',
    description: 'Full-service dining with starters, mains and desserts',
    cuisineType: 'Multi-cuisine Restaurant',
    tagline: 'Freshly prepared favourites, served straight to your table',
    accentColor: '#DC2626',
  },
  {
    id: 'bar',
    label: 'Bar & Lounge',
    short: 'Bar',
    description: 'Cocktails, bar bites and late-night plates',
    cuisineType: 'Bar & Lounge',
    tagline: 'Craft cocktails, chilled pours & shareable bar bites',
    accentColor: '#B45309',
  },
  {
    id: 'cloud-kitchen',
    label: 'Cloud Kitchen',
    short: 'Cloud Kitchen',
    description: 'Delivery-first bowls, rolls and comfort food',
    cuisineType: 'Cloud Kitchen',
    tagline: 'Kitchen-fresh bowls and rolls, packed for delivery',
    accentColor: '#1D4ED8',
  },
  {
    id: 'food-truck',
    label: 'Food Truck',
    short: 'Food Truck',
    description: 'Street food, rolls, snacks and quick bites',
    cuisineType: 'Street Food & Food Truck',
    tagline: 'Big street-food flavours, served hot off the griddle',
    accentColor: '#7C3AED',
  },
  {
    id: 'other',
    label: 'Something Else',
    short: 'Other',
    description: 'Cafeteria, dessert shop, cloud brand or multi-cuisine',
    cuisineType: 'Multi-cuisine',
    tagline: 'A little bit of everything, made fresh to order',
    accentColor: '#334155',
  },
];

export function getBusinessTypeMeta(type: BusinessType | undefined): BusinessTypeMeta {
  return BUSINESS_TYPES.find((b) => b.id === type) ?? BUSINESS_TYPES[1];
}

const DISHES: Record<BusinessType, TemplateDish[]> = {
  cafe: [
    { name: 'Butter Croissant', description: 'Flaky, 27-layer cultured butter croissant baked fresh every morning.', price: 120, category: 'Bakery', dietary: ['veg'], prepMinutes: 3, calories: 310 },
    { name: 'Pistachio Rose Latte', description: 'Double espresso, steamed milk, roasted pistachio and a whisper of rose.', price: 240, category: 'Coffee', dietary: ['veg'], prepMinutes: 4, calories: 190 },
    { name: 'Avocado Sourdough Toast', description: 'Smashed avocado, chilli flakes, lemon and toasted seeds on country sourdough.', price: 320, category: 'All-Day Brunch', dietary: ['vegan'], prepMinutes: 8, calories: 380 },
    { name: 'Iced Filter Coffee', description: 'Slow-brewed house filter decoction over milk and ice.', price: 180, category: 'Coffee', dietary: ['veg'], prepMinutes: 3, calories: 150 },
    { name: 'Blueberry Pancake Stack', description: 'Buttermilk pancakes, blueberry compote and maple butter.', price: 290, category: 'All-Day Brunch', dietary: ['veg'], prepMinutes: 10, calories: 520 },
    { name: 'Chicken Pesto Panini', description: 'Grilled chicken, basil pesto, mozzarella and tomato in focaccia.', price: 340, category: 'Sandwiches', dietary: [], prepMinutes: 9, calories: 460 },
    { name: 'Dark Chocolate Brownie', description: 'Fudgy 70% cocoa brownie with a crackly top and sea salt.', price: 190, category: 'Bakery', dietary: ['veg'], prepMinutes: 2, calories: 390 },
    { name: 'Matcha Ceremony Bowl', description: 'Ceremonial matcha, oat milk, chia and toasted coconut.', price: 260, category: 'Coffee', dietary: ['vegan', 'gf'], prepMinutes: 4, calories: 170 },
    { name: 'Mushroom & Cheese Omelette', description: 'Three-egg omelette, sautéed mushrooms, cheddar and herbs.', price: 280, category: 'All-Day Brunch', dietary: ['veg', 'gf'], prepMinutes: 7, calories: 420 },
    { name: 'Cold Brew Tonic', description: '18-hour cold brew, tonic water and a twist of orange.', price: 220, category: 'Coffee', dietary: ['vegan', 'gf'], prepMinutes: 3, calories: 40 },
  ],
  restaurant: [
    { name: 'Paneer Tikka Lababdar', description: 'Charred paneer in a smoky tomato-butter gravy, finished with cream.', price: 340, category: 'Starters', dietary: ['veg', 'chef-special'], prepMinutes: 12, calories: 430 },
    { name: 'Tandoori Chicken (Half)', description: 'Yogurt-and-spice marinated chicken from the clay oven.', price: 420, category: 'Starters', dietary: ['gf', 'spicy'], prepMinutes: 15, calories: 520 },
    { name: 'Dal Makhani', description: 'Black lentils simmered overnight with butter and cream.', price: 340, category: 'Mains', dietary: ['veg'], prepMinutes: 12, calories: 380 },
    { name: 'Butter Chicken', description: 'Tandoori chicken in a velvety tomato-fenugreek makhani sauce.', price: 460, category: 'Mains', dietary: ['gf', 'chef-special'], prepMinutes: 15, calories: 610 },
    { name: 'Veg Dum Biryani', description: 'Sealed clay-pot biryani with saffron rice, vegetables and mint.', price: 380, category: 'Mains', dietary: ['veg', 'spicy'], prepMinutes: 20, calories: 590 },
    { name: 'Garlic Butter Naan', description: 'Blistered tandoori naan brushed with garlic butter and coriander.', price: 70, category: 'Breads & Rice', dietary: ['veg'], prepMinutes: 4, calories: 240 },
    { name: 'Jeera Rice', description: 'Long-grain basmati tossed with cumin and ghee.', price: 160, category: 'Breads & Rice', dietary: ['veg', 'gf'], prepMinutes: 8, calories: 280 },
    { name: 'Masala Chaas', description: 'Chilled spiced buttermilk with roasted cumin and curry leaf.', price: 90, category: 'Drinks', dietary: ['veg', 'gf'], prepMinutes: 3, calories: 70 },
    { name: 'Gulab Jamun (2 pcs)', description: 'Warm milk dumplings soaked in cardamom-rose syrup.', price: 150, category: 'Desserts', dietary: ['veg'], prepMinutes: 4, calories: 330 },
    { name: 'Tandoori Mushroom', description: 'Thick mushroom caps in a tangy hung-curd marinade.', price: 300, category: 'Starters', dietary: ['veg', 'gf'], prepMinutes: 12, calories: 260 },
  ],
  bar: [
    { name: 'Smoked Whiskey Sour', description: 'Bourbon, fresh lemon, bitters and an oak-smoke finish.', price: 420, category: 'Cocktails', dietary: [], prepMinutes: 5, calories: 210 },
    { name: 'Basil Gimlet', description: 'Gin, lime cordial and fresh basil, shaken and served up.', price: 390, category: 'Cocktails', dietary: [], prepMinutes: 4, calories: 180 },
    { name: 'Loaded Peri Peri Fries', description: 'Crispy fries, peri peri dust, cheese sauce and jalapeños.', price: 260, category: 'Bar Bites', dietary: ['veg', 'spicy'], prepMinutes: 10, calories: 510 },
    { name: 'Crispy Chicken Wings', description: 'Double-fried wings tossed in honey-chilli glaze.', price: 380, category: 'Bar Bites', dietary: ['spicy'], prepMinutes: 12, calories: 620 },
    { name: 'Truffle Cheese Nachos', description: 'Corn chips, truffle cheese, pico de gallo and sour cream.', price: 340, category: 'Bar Bites', dietary: ['veg'], prepMinutes: 9, calories: 580 },
    { name: 'Virgin Mojito', description: 'Lime, mint, cane sugar and soda over crushed ice.', price: 220, category: 'Mocktails', dietary: ['vegan', 'gf'], prepMinutes: 4, calories: 120 },
    { name: 'Chilli Garlic Prawns', description: 'Seared prawns in chilli-garlic butter with toasted baguette.', price: 460, category: 'Small Plates', dietary: ['gf', 'spicy'], prepMinutes: 11, calories: 360 },
    { name: 'Paneer Chilli Dry', description: 'Crisp paneer, peppers and spring onion in a spicy soy glaze.', price: 320, category: 'Small Plates', dietary: ['veg', 'spicy'], prepMinutes: 10, calories: 410 },
    { name: 'Classic Long Island Iced Tea', description: 'Five spirits, cola, lemon and a citrus finish.', price: 520, category: 'Cocktails', dietary: [], prepMinutes: 6, calories: 280 },
    { name: 'Salted Caramel Affogato', description: 'Vanilla gelato drowned in espresso with salted caramel.', price: 240, category: 'Desserts', dietary: ['veg'], prepMinutes: 4, calories: 310 },
  ],
  'cloud-kitchen': [
    { name: 'Chicken Tikka Bowl', description: 'Smoky chicken tikka, jeera rice, salad and mint chutney.', price: 320, category: 'Rice Bowls', dietary: ['gf', 'spicy'], prepMinutes: 12, calories: 560 },
    { name: 'Paneer Makhani Bowl', description: 'Paneer in creamy tomato makhani with rice and slaw.', price: 290, category: 'Rice Bowls', dietary: ['veg'], prepMinutes: 12, calories: 530 },
    { name: 'Smoky Butter Chicken Roll', description: 'Tandoori chicken, makhani sauce and onions in a flaky paratha.', price: 260, category: 'Rolls & Wraps', dietary: ['spicy'], prepMinutes: 10, calories: 470 },
    { name: 'Aloo Tikki Burger', description: 'Crispy potato tikka, mint mayo and pickled onion in a soft bun.', price: 180, category: 'Burgers', dietary: ['veg'], prepMinutes: 8, calories: 430 },
    { name: 'Peri Peri Fries', description: 'Golden fries tossed in house peri peri seasoning.', price: 120, category: 'Sides', dietary: ['vegan', 'spicy'], prepMinutes: 6, calories: 330 },
    { name: 'Masala Lemonade', description: 'Fresh lime, black salt, roasted cumin and mint.', price: 90, category: 'Beverages', dietary: ['vegan', 'gf'], prepMinutes: 3, calories: 80 },
    { name: 'Egg Curry Rice Bowl', description: 'Boiled eggs in onion-tomato masala with steamed rice.', price: 280, category: 'Rice Bowls', dietary: ['gf', 'spicy'], prepMinutes: 14, calories: 510 },
    { name: 'Chocolate Lava Cake', description: 'Warm chocolate cake with a molten centre.', price: 160, category: 'Desserts', dietary: ['veg'], prepMinutes: 6, calories: 380 },
    { name: 'Chicken Seekh Kebab', description: 'Minced chicken skewers with mint chutney and onion salad.', price: 300, category: 'Starters', dietary: ['gf'], prepMinutes: 12, calories: 420 },
    { name: 'Rajma Chawal Bowl', description: 'Slow-cooked kidney beans, steamed rice and ghee tempering.', price: 240, category: 'Rice Bowls', dietary: ['vegan', 'gf'], prepMinutes: 12, calories: 490 },
  ],
  'food-truck': [
    { name: 'Vada Pav', description: 'Spiced potato vada, dry garlic chutney and a soft pav.', price: 80, category: 'Street Bites', dietary: ['veg', 'spicy'], prepMinutes: 4, calories: 290 },
    { name: 'Paneer Kathi Roll', description: 'Paneer, peppers and mint chutney wrapped in flaky paratha.', price: 180, category: 'Rolls', dietary: ['veg', 'spicy'], prepMinutes: 8, calories: 420 },
    { name: 'Chicken Kathi Roll', description: 'Tandoori chicken, pickled onion and chutney in paratha.', price: 220, category: 'Rolls', dietary: ['spicy'], prepMinutes: 9, calories: 480 },
    { name: 'Loaded Nachos', description: 'Corn chips, cheese, salsa, jalapeños and sour cream.', price: 220, category: 'Street Bites', dietary: ['veg', 'spicy'], prepMinutes: 7, calories: 520 },
    { name: 'Masala Corn Cup', description: 'Steamed sweet corn with butter, chilli and lime.', price: 100, category: 'Street Bites', dietary: ['veg', 'gf'], prepMinutes: 4, calories: 180 },
    { name: 'Cold Coffee Shake', description: 'Thick cold coffee blended with ice cream and chocolate.', price: 150, category: 'Beverages', dietary: ['veg'], prepMinutes: 4, calories: 340 },
    { name: 'Cheesy Fries', description: 'Fries smothered in molten cheese sauce and herbs.', price: 140, category: 'Street Bites', dietary: ['veg'], prepMinutes: 6, calories: 460 },
    { name: 'Tandoori Momos', description: 'Steamed veg momos charred in tandoori masala.', price: 190, category: 'Street Bites', dietary: ['veg', 'spicy'], prepMinutes: 10, calories: 360 },
    { name: 'Chicken Momos', description: 'Juicy chicken dumplings with fiery red chutney.', price: 200, category: 'Street Bites', dietary: ['spicy'], prepMinutes: 10, calories: 390 },
    { name: 'Brownie Shake', description: 'Chocolate brownie blended into a thick vanilla shake.', price: 180, category: 'Beverages', dietary: ['veg'], prepMinutes: 4, calories: 480 },
  ],
  other: [
    { name: "Chef's Special Pasta", description: 'Penne in a slow-cooked tomato basil sauce with parmesan.', price: 380, category: 'Mains', dietary: ['veg'], prepMinutes: 15, calories: 560 },
    { name: 'Grilled Chicken Steak', description: 'Herb-marinated chicken breast, mash and pepper jus.', price: 520, category: 'Mains', dietary: ['gf'], prepMinutes: 18, calories: 620 },
    { name: 'Veg Manchurian', description: 'Crisp vegetable dumplings in a tangy Indo-Chinese sauce.', price: 260, category: 'Starters', dietary: ['veg', 'spicy'], prepMinutes: 12, calories: 390 },
    { name: 'Cheese Garlic Bread', description: 'Toasted garlic bread topped with bubbling mozzarella.', price: 180, category: 'Starters', dietary: ['veg'], prepMinutes: 6, calories: 340 },
    { name: 'Burnt Garlic Fried Rice', description: 'Wok-tossed rice with vegetables, garlic and soy.', price: 240, category: 'Mains', dietary: ['vegan'], prepMinutes: 10, calories: 480 },
    { name: 'Hakka Noodles', description: 'Street-style noodles with julienned vegetables and chilli.', price: 220, category: 'Mains', dietary: ['vegan', 'spicy'], prepMinutes: 10, calories: 460 },
    { name: 'Lemon Iced Tea', description: 'Brewed black tea, lemon and a touch of cane sugar.', price: 120, category: 'Drinks', dietary: ['vegan', 'gf'], prepMinutes: 3, calories: 90 },
    { name: 'Brownie with Ice Cream', description: 'Warm fudge brownie with vanilla ice cream.', price: 220, category: 'Desserts', dietary: ['veg'], prepMinutes: 4, calories: 480 },
    { name: 'Chicken Caesar Salad', description: 'Grilled chicken, romaine, parmesan and creamy dressing.', price: 340, category: 'Starters', dietary: ['gf'], prepMinutes: 10, calories: 380 },
    { name: 'Mushroom Stroganoff', description: 'Mushrooms in a creamy paprika sauce with herbed rice.', price: 360, category: 'Mains', dietary: ['veg'], prepMinutes: 15, calories: 520 },
  ],
};

function shuffle<T>(items: T[]): T[] {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

/**
 * Returns a randomized selection of dishes for the chosen business type.
 * Owners can edit, re-price or delete every item after signup.
 */
export function generateTemplateMenu(type: BusinessType, count?: number): MenuItem[] {
  const pool = DISHES[type] ?? DISHES.restaurant;
  const target = Math.max(4, Math.min(pool.length, count ?? 8 + Math.floor(Math.random() * 3)));
  const picked = shuffle(pool).slice(0, target);
  const stamp = Date.now().toString(36);

  return picked.map((dish, index) => ({
    id: `tpl-${type}-${stamp}-${index}-${Math.random().toString(36).slice(2, 5)}`,
    name: dish.name,
    description: dish.description,
    price: dish.price,
    category: dish.category,
    dietary: dish.dietary,
    prepMinutes: dish.prepMinutes,
    available: true,
    calories: dish.calories,
  }));
}
