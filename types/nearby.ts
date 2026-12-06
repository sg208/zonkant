export interface NearbyPhoto {
  url: string;
  // iNaturalist attribution string, licence included; required to show the photo
  credit: string;
}

export interface NearbySpecies {
  id: number;
  scientificName: string;
  commonName: string | null;
  // Research-grade observations of this species around the point
  count: number;
  photo: NearbyPhoto | null;
}

export interface NearbyPage {
  // Distinct species iNaturalist counts around the point; can exceed the list
  total: number;
  species: NearbySpecies[];
}

export type NearbyStatus = 'idle' | 'loading' | 'results' | 'empty' | 'error';
