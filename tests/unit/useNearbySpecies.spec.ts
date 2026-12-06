import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useNearbySpecies } from '~/composables/useNearbySpecies';
import type { AppLocale } from '~/types/locale';
import type { LatLon } from '~/types/sun';

const BODY = {
  total_results: 1,
  results: [{ count: 5, taxon: { id: 1, name: 'Columba livia' } }],
};

const okResponse = (body: unknown = BODY): Response =>
  new Response(JSON.stringify(body), { status: 200 });

const fetchMock = vi.fn();
const DEBOUNCE_MS = 400;
const flush = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
};

const setup = (): {
  point: Ref<LatLon>;
  locale: Ref<AppLocale>;
  nearby: ReturnType<typeof useNearbySpecies>;
} => {
  const point = ref<LatLon>({ lat: 52.3731, lon: 4.8926 });
  const locale = ref<AppLocale>('en');
  return { point, locale, nearby: useNearbySpecies(point, locale) };
};

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => okResponse());
  vi.stubGlobal('fetch', fetchMock);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('useNearbySpecies', () => {
  it('sends nothing until the user asks', async () => {
    const { point, nearby } = setup();
    point.value = { lat: 10, lon: 10 };
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(nearby.status.value).toBe('idle');
  });

  it('fetches right away on show, with only a signal', async () => {
    const { nearby } = setup();
    nearby.show();
    expect(nearby.status.value).toBe('loading');
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
      'lat=52.37&lng=4.89'
    );
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(Object.keys(init)).toEqual(['signal']);
    expect(nearby.status.value).toBe('results');
    expect(nearby.total.value).toBe(1);
    expect(nearby.species.value[0]?.scientificName).toBe('Columba livia');
  });

  it('follows the point once shown, debounced, and aborts the stale request', async () => {
    const signals: AbortSignal[] = [];
    const resolvers: Array<(response: Response) => void> = [];
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((resolve) => {
          signals.push(init.signal as AbortSignal);
          resolvers.push(resolve);
        })
    );
    const { point, nearby } = setup();
    nearby.show();
    await vi.advanceTimersByTimeAsync(0);
    point.value = { lat: 48.85, lon: 2.35 };
    await vi.advanceTimersByTimeAsync(0);
    expect(signals[0]?.aborted).toBe(true);
    expect(nearby.status.value).toBe('loading');
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS - 1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain(
      'lat=48.85&lng=2.35'
    );
    resolvers[0]?.(okResponse({ total_results: 9, results: [] }));
    await vi.advanceTimersByTimeAsync(0);
    expect(nearby.status.value).toBe('loading');
    resolvers[1]?.(okResponse());
    await vi.advanceTimersByTimeAsync(0);
    expect(nearby.status.value).toBe('results');
    expect(nearby.total.value).toBe(1);
  });

  it('refetches in the new language', async () => {
    const { locale, nearby } = setup();
    nearby.show();
    await vi.advanceTimersByTimeAsync(0);
    locale.value = 'nl';
    await flush();
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('locale=nl');
  });

  it('answers a repeat point from memory', async () => {
    const { point, nearby } = setup();
    nearby.show();
    await vi.advanceTimersByTimeAsync(0);
    point.value = { lat: 48.85, lon: 2.35 };
    await flush();
    point.value = { lat: 52.3731, lon: 4.8926 };
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(nearby.status.value).toBe('results');
    expect(nearby.total.value).toBe(1);
  });

  it('reports empty', async () => {
    fetchMock.mockImplementation(async () =>
      okResponse({ total_results: 0, results: [] })
    );
    const { nearby } = setup();
    nearby.show();
    await vi.advanceTimersByTimeAsync(0);
    expect(nearby.status.value).toBe('empty');
  });

  it.each([
    [
      'non-OK',
      async (): Promise<Response> => new Response('x', { status: 429 }),
    ],
    [
      'network error',
      async (): Promise<Response> => {
        throw new TypeError('Failed to fetch');
      },
    ],
    [
      'malformed JSON',
      async (): Promise<Response> => new Response('<html>', { status: 200 }),
    ],
  ])('reports error on %s without logging', async (_name, impl) => {
    fetchMock.mockImplementation(impl);
    const spies = (['log', 'error', 'warn'] as const).map((method) =>
      vi.spyOn(console, method)
    );
    const { nearby } = setup();
    nearby.show();
    await vi.advanceTimersByTimeAsync(0);
    expect(nearby.status.value).toBe('error');
    expect(nearby.species.value).toEqual([]);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it('gives up after 8 seconds and reports error', async () => {
    let signal: AbortSignal | undefined;
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          signal = init.signal as AbortSignal;
          signal.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError'))
          );
        })
    );
    const { nearby } = setup();
    nearby.show();
    await vi.advanceTimersByTimeAsync(7999);
    expect(nearby.status.value).toBe('loading');
    await vi.advanceTimersByTimeAsync(1);
    expect(signal?.aborted).toBe(true);
    expect(nearby.status.value).toBe('error');
  });

  it('retry fetches again after an error', async () => {
    fetchMock.mockImplementationOnce(
      async () => new Response('x', { status: 500 })
    );
    const { nearby } = setup();
    nearby.show();
    await vi.advanceTimersByTimeAsync(0);
    expect(nearby.status.value).toBe('error');
    nearby.retry();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(nearby.status.value).toBe('results');
  });
});
