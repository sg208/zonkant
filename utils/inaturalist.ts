import type { AppLocale } from '~/types/locale';
import type { NearbyPage, NearbyPhoto, NearbySpecies } from '~/types/nearby';
import type { LatLon } from '~/types/sun';

// Ported from Field Guide (sg208/fieldguide src/lib/inatMap.ts): same endpoint,
// research grade only, plain GET without custom headers (no CORS preflight)
const ENDPOINT = 'https://api.inaturalist.org/v1/observations/species_counts';
const TAXON_PAGE = 'https://www.inaturalist.org/taxa/';
// Keep in sync with img-src in public/_headers
export const PHOTO_HOSTS = [
  'inaturalist-open-data.s3.amazonaws.com',
  'static.inaturalist.org',
];
export const NEARBY_RADIUS_KM = 3;
export const NEARBY_LIMIT = 10;
// Two decimals is about 1 km, so the exact tapped or located point never leaves the device
const COORD_DECIMALS = 2;

export const buildSpeciesCountsUrl = (
  point: LatLon,
  locale: AppLocale
): string => {
  const query = new URLSearchParams({
    lat: point.lat.toFixed(COORD_DECIMALS),
    lng: point.lon.toFixed(COORD_DECIMALS),
    radius: String(NEARBY_RADIUS_KM),
    quality_grade: 'research',
    locale,
    per_page: String(NEARBY_LIMIT),
  });
  return `${ENDPOINT}?${query}`;
};

export const taxonPageUrl = (id: number): string => `${TAXON_PAGE}${id}`;

// iNaturalist appends ", uploaded by <login>" to credits; Field Guide drops it too
export const creditText = (attribution: string): string => {
  const uploaderAt = attribution.search(/,\s*uploaded by\s/i);
  const credit =
    uploaderAt === -1 ? attribution : attribution.slice(0, uploaderAt);
  return credit.trim();
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const text = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

const isPhotoHost = (url: string): boolean => {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && PHOTO_HOSTS.includes(parsed.host);
  } catch {
    return false;
  }
};

// No credit, no photo: iNaturalist photos are licensed per photographer
const toPhoto = (raw: unknown): NearbyPhoto | null => {
  if (!isRecord(raw)) return null;
  const url = text(raw.square_url) || text(raw.url);
  const credit = creditText(text(raw.attribution));
  if (!credit || !isPhotoHost(url)) return null;
  return { url, credit };
};

const toSpecies = (row: unknown): NearbySpecies | null => {
  if (!isRecord(row) || !isRecord(row.taxon)) return null;
  const { taxon } = row;
  const scientificName = text(taxon.name);
  if (typeof taxon.id !== 'number' || !scientificName) return null;
  return {
    id: taxon.id,
    scientificName,
    commonName: text(taxon.preferred_common_name) || null,
    count: typeof row.count === 'number' ? row.count : 0,
    photo: toPhoto(taxon.default_photo),
  };
};

export const parseSpeciesCounts = (json: unknown): NearbyPage => {
  if (!isRecord(json) || !Array.isArray(json.results)) {
    return { total: 0, species: [] };
  }
  const species = json.results
    .map(toSpecies)
    .filter((item): item is NearbySpecies => item !== null);
  const total =
    typeof json.total_results === 'number'
      ? json.total_results
      : species.length;
  return { total, species };
};
