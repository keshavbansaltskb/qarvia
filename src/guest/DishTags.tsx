import { Flame, Star, WheatOff } from 'lucide-react';
import type { DietaryTag, MenuItem } from '../types';

export function DishTags({ item }: { item: MenuItem }) {
  if (item.dietary.length === 0) return null;
  const has = (tag: DietaryTag) => item.dietary.includes(tag);
  return (
    <div className="m-tags">
      {(has('veg') || has('vegan')) && (
        <span>
          <i className="m-veg" aria-hidden="true" />
          {has('vegan') ? 'Vegan' : 'Veg'}
        </span>
      )}
      {has('gf') && (
        <span>
          <WheatOff className="h-3.5 w-3.5" aria-hidden="true" /> Gluten-free
        </span>
      )}
      {has('spicy') && (
        <span>
          <Flame className="h-3.5 w-3.5" aria-hidden="true" /> Spicy
        </span>
      )}
      {has('chef-special') && (
        <span>
          <Star className="h-3.5 w-3.5" aria-hidden="true" /> Chef’s pick
        </span>
      )}
    </div>
  );
}
