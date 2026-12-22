import { useEffect } from 'react';
import {
  isMenuDesignId,
  isPremiumDesign,
  MENU_DESIGN_IDS,
  type MenuDesignId,
} from '../../api/_lib/plans';
import { loadFonts } from '../utils/fonts';

export interface MenuDesign {
  id: MenuDesignId;
  name: string;
  blurb: string;
  premium: boolean;
  /** Google Fonts families, loaded only when this design is on screen. */
  fonts?: string;
}

const DETAILS: Record<MenuDesignId, Omit<MenuDesign, 'id' | 'premium'>> = {
  classic: {
    name: 'Classic',
    blurb: 'Clean paper cards with your brand colour on top. Suits any place.',
  },
  courtyard: {
    name: 'Courtyard',
    blurb: 'Pink sandstone, a scalloped arch and old palace lettering.',
    fonts: 'Mukta:wght@400;600;700&family=Rozha+One',
  },
  'chai-stall': {
    name: 'Chai Stall',
    blurb: 'Hand-painted signboard yellow with loud blue lettering.',
    fonts: 'Hind:wght@400;500;600;700&family=Shrikhand',
  },
  'night-market': {
    name: 'Night Market',
    blurb: 'Dark, glowing and easy on the eyes. Made for bars and late dinners.',
    fonts: 'Bungee&family=Saira:wght@400;500;600;700',
  },
  botanica: {
    name: 'Botanica',
    blurb: 'A quiet garden-party menu with dotted price lines and fine serif type.',
    fonts: 'Cormorant+Garamond:wght@500;600;700&family=Jost:wght@400;500;600',
  },
  'print-room': {
    name: 'Print Room',
    blurb: 'Set like the front page of a newspaper, with numbered dishes.',
    fonts: 'Libre+Franklin:wght@400;500;600;700&family=Playfair+Display:wght@700;900',
  },
  coastline: {
    name: 'Coastline',
    blurb: 'Glazed blue tiles and whitewash, for seafood, brunch and beach cafés.',
    fonts: 'Karla:wght@400;500;600;700&family=Marcellus',
  },
};

export const MENU_DESIGNS: MenuDesign[] = MENU_DESIGN_IDS.map((id) => ({
  id,
  premium: isPremiumDesign(id),
  ...DETAILS[id],
}));

export function designOf(id: string | undefined): MenuDesign {
  return MENU_DESIGNS.find((d) => d.id === (isMenuDesignId(id) ? id : 'classic'))!;
}

export function useDesignFonts(designs: MenuDesign[]) {
  const wanted = designs.map((d) => d.fonts ?? '').join('|');
  useEffect(() => {
    wanted.split('|').filter(Boolean).forEach(loadFonts);
  }, [wanted]);
}
