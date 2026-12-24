/**
 * The backend Product entity predates the drone/electronics catalogue, so
 * verified catalogue metadata (brand, model, subcategory, specs and source)
 * is stored inside the existing Description field using a small line format:
 *
 *   Brand: DJI
 *   Model: Mini 4 Pro
 *   Subcategory: Camera Drones
 *   Summary: Short plain-language product description.
 *   Specs: Weight: 249 g | Max flight time: 34 min
 *   Source: https://example.com/product
 *   Stock note: Demo stock quantity (not live inventory).
 *
 * Keeping the data in the existing field avoids a database migration and
 * keeps every product fully editable in the existing admin product form.
 * Ordinary free-text descriptions still parse cleanly with no metadata.
 */

export interface ProductSpec {
  label: string;
  value: string;
}

export interface ProductMetadata {
  brand?: string;
  model?: string;
  subcategory?: string;
  summary?: string;
  specs: ProductSpec[];
  sourceUrl?: string;
  demoStock: boolean;
}

const LABELS: Record<string, keyof Pick<ProductMetadata, 'brand' | 'model' | 'subcategory' | 'summary'>> = {
  brand: 'brand',
  model: 'model',
  subcategory: 'subcategory',
  summary: 'summary',
};

function isSafeHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

export function parseProductMetadata(
  description?: string | null,
): ProductMetadata {
  const metadata: ProductMetadata = { specs: [], demoStock: false };

  if (!description) {
    return metadata;
  }

  const looseLines: string[] = [];

  for (const rawLine of description.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }

    const separator = line.indexOf(':');
    if (separator === -1) {
      looseLines.push(line);
      continue;
    }

    const key = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();

    if (!value) {
      continue;
    }

    const mapped = LABELS[key];
    if (mapped) {
      metadata[mapped] = value;
      continue;
    }

    if (key === 'specs' || key === 'specifications') {
      for (const part of value.split('|')) {
        const specSeparator = part.indexOf(':');
        if (specSeparator === -1) {
          continue;
        }
        const label = part.slice(0, specSeparator).trim();
        const specValue = part.slice(specSeparator + 1).trim();
        if (label && specValue) {
          metadata.specs.push({ label, value: specValue });
        }
      }
      continue;
    }

    if (key === 'source' || key === 'source url') {
      if (isSafeHttpUrl(value)) {
        metadata.sourceUrl = value;
      }
      continue;
    }

    if (key === 'stock note') {
      metadata.demoStock = /demo/i.test(value);
      continue;
    }

    if (/demo stock/i.test(line)) {
      metadata.demoStock = true;
    }

    looseLines.push(line);
  }

  if (!metadata.summary && looseLines.length > 0) {
    metadata.summary = looseLines.join(' ');
  }

  if (!metadata.summary && !metadata.brand && metadata.specs.length === 0) {
    // Plain free-text description: keep it as the summary so detail pages do
    // not need a special case and the original text still renders verbatim.
    metadata.summary = description;
  }

  return metadata;
}
