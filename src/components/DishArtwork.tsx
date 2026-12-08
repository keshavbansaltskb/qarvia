import {
  ChefHat,
  Coffee,
  CupSoda,
  Flame,
  Leaf,
  Pizza,
  Salad,
  Soup,
  Sparkles,
  Utensils,
  WheatOff,
} from 'lucide-react';
import type { DietaryTag } from '../types';

export function CategoryIcon({
  category,
  className = 'w-5 h-5',
}: {
  category: string;
  className?: string;
}) {
  const lower = category.toLowerCase();
  if (lower.includes('pizza')) return <Pizza className={className} aria-hidden="true" />;
  if (lower.includes('ramen') || lower.includes('soup') || lower.includes('curry') || lower.includes('curries'))
    return <Soup className={className} aria-hidden="true" />;
  if (lower.includes('coffee') || lower.includes('chai') || lower.includes('tea'))
    return <Coffee className={className} aria-hidden="true" />;
  if (lower.includes('drink') || lower.includes('spritz') || lower.includes('lassi'))
    return <CupSoda className={className} aria-hidden="true" />;
  if (lower.includes('salad') || lower.includes('chaat') || lower.includes('antipasti'))
    return <Salad className={className} aria-hidden="true" />;
  if (lower.includes('bakery') || lower.includes('dolci') || lower.includes('dessert'))
    return <Sparkles className={className} aria-hidden="true" />;
  return <Utensils className={className} aria-hidden="true" />;
}

const DIETARY_META: Record<
  DietaryTag,
  { label: string; bg: string; text: string; border: string }
> = {
  veg: {
    label: 'Veg',
    bg: 'bg-emerald-50',
    text: 'text-emerald-800',
    border: 'border-emerald-200',
  },
  vegan: {
    label: 'Vegan',
    bg: 'bg-teal-50',
    text: 'text-teal-800',
    border: 'border-teal-200',
  },
  gf: {
    label: 'GF',
    bg: 'bg-amber-50',
    text: 'text-amber-900',
    border: 'border-amber-200',
  },
  spicy: {
    label: 'Spicy',
    bg: 'bg-red-50',
    text: 'text-red-800',
    border: 'border-red-200',
  },
  'chef-special': {
    label: 'Chef Pick',
    bg: 'bg-yellow-50',
    text: 'text-[#854D0E]',
    border: 'border-yellow-300',
  },
};

export function DietaryBadges({ tags }: { tags: DietaryTag[] }) {
  if (!tags || tags.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {tags.map((tag) => {
        const meta = DIETARY_META[tag];
        return (
          <span
            key={tag}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${meta.bg} ${meta.text} ${meta.border}`}
          >
            {tag === 'veg' || tag === 'vegan' ? (
              <Leaf className="w-3 h-3" aria-hidden="true" />
            ) : tag === 'spicy' ? (
              <Flame className="w-3 h-3" aria-hidden="true" />
            ) : tag === 'gf' ? (
              <WheatOff className="w-3 h-3" aria-hidden="true" />
            ) : (
              <ChefHat className="w-3 h-3" aria-hidden="true" />
            )}
            {meta.label}
          </span>
        );
      })}
    </div>
  );
}
