export interface ParsedMenuItem {
  name: string;
  price: number;
  category: string;
}

const KNOWN_CATEGORY_PATTERNS = [
  'starters',
  'appetizers',
  'mains',
  'main course',
  'main courses',
  'breads',
  'rice',
  'biryani',
  'desserts',
  'drinks',
  'beverages',
  'cocktails',
  'mocktails',
  'snacks',
  'breakfast',
  'bakery',
  'pizza',
  'pasta',
  'burgers',
  'sides',
  'soups',
  'salads',
  'small plates',
  'bar bites',
  'combos',
  'thali',
];

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function looksLikeHeading(line: string): boolean {
  const cleaned = line.replace(/[:\s]+$/g, '').trim();
  if (!cleaned || cleaned.length > 46) return false;
  if (/\d/.test(cleaned)) return false;
  if (/[|•]/.test(cleaned)) return false;
  const lower = cleaned.toLowerCase();
  if (KNOWN_CATEGORY_PATTERNS.some((pattern) => lower === pattern || lower.startsWith(`${pattern} `))) {
    return true;
  }
  return cleaned === cleaned.toUpperCase() && /[A-Z]/.test(cleaned) && cleaned.split(/\s+/).length <= 4;
}

function cleanName(raw: string): string {
  return raw
    .replace(/[.·•…\-–—_|:]+$/g, '')
    .replace(/^[.·•…\-–—_|:]+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Best-effort parser for menu text extracted from a PDF or pasted by an owner.
 * It intentionally favours a clean editable result over perfect line fidelity:
 * every parsed row can be reviewed before it is imported.
 */
export function parseMenuText(raw: string, fallbackCategory = 'Imported Menu'): ParsedMenuItem[] {
  const lines = raw
    .replace(/\u00a0/g, ' ')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const items: ParsedMenuItem[] = [];
  const seen = new Set<string>();
  let category = fallbackCategory;
  let previousText = '';

  const pricePattern = /(?:₹|rs\.?|inr)?\s*(\d{1,5})(?:\.\d{1,2})?\s*(?:\/-)?\s*$/i;

  for (const line of lines) {
    if (looksLikeHeading(line)) {
      category = titleCase(line.replace(/[:\s]+$/g, '').trim());
      previousText = '';
      continue;
    }

    const priceMatch = line.match(pricePattern);
    if (!priceMatch) {
      // Keep the last useful line in case the price sits on its own line.
      if (line.length <= 80 && !/^(page|menu|tax|gst|address|phone|\+91)/i.test(line)) {
        previousText = line;
      }
      continue;
    }

    const price = Number(priceMatch[1]);
    if (!Number.isFinite(price) || price <= 0 || price > 100000) {
      previousText = '';
      continue;
    }

    let name = cleanName(line.slice(0, priceMatch.index).replace(/[.·•…\-–—_|:]+$/g, ''));
    if (name.length < 2 || /^\d+$/.test(name)) {
      name = cleanName(previousText);
    }
    if (name.length < 2 || /^\d+$/.test(name) || /^(menu|price|rate|amount)$/i.test(name)) {
      previousText = '';
      continue;
    }

    // Drop obvious footers or contact lines that happen to end in a number.
    if (/@|www\.|https?:\/\//i.test(name)) {
      previousText = '';
      continue;
    }

    const key = `${name.toLowerCase()}|${price}`;
    if (!seen.has(key)) {
      seen.add(key);
      items.push({ name, price, category });
    }
    previousText = '';
    if (items.length >= 250) break;
  }

  return items;
}
