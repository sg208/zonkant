import { describe, expect, it } from 'vitest';
import {
  buildSpeciesCountsUrl,
  creditText,
  parseSpeciesCounts,
  taxonPageUrl,
} from '~/utils/inaturalist';

const RAW = {
  total_results: 42,
  results: [
    {
      count: 17,
      taxon: {
        id: 3017,
        name: 'Columba livia',
        preferred_common_name: 'Rock Pigeon',
        default_photo: {
          square_url:
            'https://inaturalist-open-data.s3.amazonaws.com/photos/1/square.jpg',
          attribution: '(c) Jane Doe, some rights reserved (CC BY-NC)',
          license_code: 'cc-by-nc',
        },
      },
    },
    {
      count: 3,
      taxon: { id: 48484, name: 'Harmonia axyridis' },
    },
  ],
};

describe('buildSpeciesCountsUrl', () => {
  it('asks for research-grade species counts around a rounded point', () => {
    const url = new URL(
      buildSpeciesCountsUrl({ lat: 52.37312, lon: 4.89261 }, 'nl')
    );
    expect(url.origin + url.pathname).toBe(
      'https://api.inaturalist.org/v1/observations/species_counts'
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      lat: '52.37',
      lng: '4.89',
      radius: '3',
      quality_grade: 'research',
      locale: 'nl',
      per_page: '10',
    });
  });

  it('rounds to about a kilometre so the exact point is never sent', () => {
    const url = new URL(
      buildSpeciesCountsUrl({ lat: -33.86785, lon: 151.20732 }, 'en')
    );
    expect(url.searchParams.get('lat')).toBe('-33.87');
    expect(url.searchParams.get('lng')).toBe('151.21');
  });
});

describe('parseSpeciesCounts', () => {
  it('maps names, counts, photo and credit', () => {
    const page = parseSpeciesCounts(RAW);
    expect(page.total).toBe(42);
    expect(page.species).toEqual([
      {
        id: 3017,
        scientificName: 'Columba livia',
        commonName: 'Rock Pigeon',
        count: 17,
        photo: {
          url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/1/square.jpg',
          credit: '(c) Jane Doe, some rights reserved (CC BY-NC)',
        },
      },
      {
        id: 48484,
        scientificName: 'Harmonia axyridis',
        commonName: null,
        count: 3,
        photo: null,
      },
    ]);
  });

  it('drops a photo without a credit or from an unknown host', () => {
    const page = parseSpeciesCounts({
      total_results: 2,
      results: [
        {
          count: 1,
          taxon: {
            id: 1,
            name: 'A a',
            default_photo: {
              square_url: 'https://static.inaturalist.org/photos/1/square.jpg',
              attribution: '  ',
            },
          },
        },
        {
          count: 1,
          taxon: {
            id: 2,
            name: 'B b',
            default_photo: {
              square_url: 'https://evil.example/square.jpg',
              attribution: '(c) X',
            },
          },
        },
      ],
    });
    expect(page.species.map((item) => item.photo)).toEqual([null, null]);
  });

  it('skips malformed rows and survives junk', () => {
    expect(parseSpeciesCounts(null)).toEqual({ total: 0, species: [] });
    expect(parseSpeciesCounts({ results: 'x' })).toEqual({
      total: 0,
      species: [],
    });
    const page = parseSpeciesCounts({
      total_results: 3,
      results: [{ count: 1 }, { count: 2, taxon: { id: 'x', name: 'Y' } }],
    });
    expect(page).toEqual({ total: 3, species: [] });
  });
});

describe('creditText', () => {
  it('drops the uploader suffix iNaturalist appends', () => {
    expect(
      creditText('(c) Jane Doe, some rights reserved (CC BY), uploaded by jdoe')
    ).toBe('(c) Jane Doe, some rights reserved (CC BY)');
  });
});

describe('taxonPageUrl', () => {
  it('links to the species page on iNaturalist', () => {
    expect(taxonPageUrl(3017)).toBe('https://www.inaturalist.org/taxa/3017');
  });
});
