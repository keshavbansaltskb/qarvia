import type { CSSProperties } from 'react';
import type { Restaurant } from '../types';
import { formatMoney } from '../utils/qr';
import type { MenuDesign } from './designs';
import { DishTags } from './DishTags';

type PreviewData = Pick<Restaurant, 'name' | 'cuisineType' | 'tagline' | 'accentColor' | 'currency' | 'menu'>;

/** The real menu markup, cropped. Shown to owners and on the website. */
export function MenuPreview({
  restaurant,
  design,
  height = 330,
}: {
  restaurant: PreviewData;
  design: MenuDesign;
  height?: number;
}) {
  const category = restaurant.menu[0]?.category ?? 'Starters';
  const dishes = restaurant.menu.filter((item) => item.category === category).slice(0, height > 400 ? 5 : 2);
  return (
    <div
      className="menu m-mini"
      data-design={design.id}
      aria-hidden="true"
      style={{ '--m-brand': restaurant.accentColor, height } as CSSProperties}
    >
      <div className="m-hero">
        <div className="m-ornament" />
        <div className="m-wrap">
          <p className="m-eyebrow">{restaurant.cuisineType}</p>
          <h3 className="m-title">{restaurant.name}</h3>
          {height > 400 && <p className="m-tagline">{restaurant.tagline}</p>}
        </div>
      </div>
      <div className="m-wrap m-section" style={{ paddingTop: 22 }}>
        <h3 className="m-heading">{category}</h3>
        <ul className="m-list">
          {dishes.map((item) => (
            <li key={item.id} className="m-dish">
              <div>
                <div className="m-dish-top">
                  <h3 className="m-dish-name">{item.name}</h3>
                  <span className="m-leader" />
                  <span className="m-price">{formatMoney(item.price, restaurant.currency)}</span>
                </div>
                <p className="m-desc">{item.description}</p>
                <DishTags item={item} />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
