import type { Ref } from 'vue';
import type { AppLocale } from '~/types/locale';
import type { NearbyPage, NearbySpecies, NearbyStatus } from '~/types/nearby';
import type { LatLon } from '~/types/sun';
import { buildSpeciesCountsUrl, parseSpeciesCounts } from '~/utils/inaturalist';

const DEBOUNCE_MS = 400;
const TIMEOUT_MS = 8000;
// Same freshness Field Guide gives species counts (src/lib/cacheTtl.ts)
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

interface CacheEntry {
  page: NearbyPage;
  expiresAt: number;
}

// Nothing is sent until show(); after that the list follows the point
export const useNearbySpecies = (
  point: Readonly<Ref<LatLon>>,
  locale: Readonly<Ref<AppLocale>>
): {
  isShown: Readonly<Ref<boolean>>;
  status: Readonly<Ref<NearbyStatus>>;
  species: Readonly<Ref<NearbySpecies[]>>;
  total: Readonly<Ref<number>>;
  show: () => void;
  retry: () => void;
} => {
  const isShown = ref(false);
  const status = ref<NearbyStatus>('idle');
  const species = ref<NearbySpecies[]>([]);
  const total = ref(0);
  // In memory only, per page visit: nothing is stored in the browser
  const cache = new Map<string, CacheEntry>();
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | undefined;

  const cancel = (): void => {
    clearTimeout(debounceTimer);
    debounceTimer = undefined;
    controller?.abort();
    controller = undefined;
  };

  const apply = (page: NearbyPage): void => {
    species.value = page.species;
    total.value = page.total;
    status.value = page.species.length > 0 ? 'results' : 'empty';
  };

  const fetchPage = async (url: string): Promise<void> => {
    const current = new AbortController();
    controller = current;
    let isTimedOut = false;
    const timeoutTimer = setTimeout(() => {
      isTimedOut = true;
      current.abort();
    }, TIMEOUT_MS);
    try {
      const response = await fetch(url, { signal: current.signal });
      if (!response.ok) throw new Error('Species request failed');
      const page = parseSpeciesCounts(await response.json());
      if (current.signal.aborted) return;
      cache.set(url, { page, expiresAt: Date.now() + CACHE_TTL_MS });
      apply(page);
    } catch {
      if (current.signal.aborted && !isTimedOut) return;
      species.value = [];
      total.value = 0;
      status.value = 'error';
    } finally {
      clearTimeout(timeoutTimer);
    }
  };

  const load = (): void => {
    cancel();
    const url = buildSpeciesCountsUrl(point.value, locale.value);
    const cached = cache.get(url);
    if (cached && cached.expiresAt > Date.now()) {
      apply(cached.page);
      return;
    }
    status.value = 'loading';
    void fetchPage(url);
  };

  const scheduleLoad = (): void => {
    cancel();
    status.value = 'loading';
    debounceTimer = setTimeout(load, DEBOUNCE_MS);
  };

  const show = (): void => {
    isShown.value = true;
    load();
  };

  watch(
    [(): number => point.value.lat, (): number => point.value.lon, locale],
    () => {
      if (isShown.value) scheduleLoad();
    }
  );

  if (getCurrentInstance()) onBeforeUnmount(cancel);

  return { isShown, status, species, total, show, retry: load };
};
