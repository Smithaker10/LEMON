export interface NakaPoint {
  id: string;
  name: string;
  nameGu?: string;
  nameHi?: string;
  lat: number;
  lng: number;
  radiusKm?: number;
  active: boolean;
  createdBy?: string;
  createdAt?: string;
}

export const DEFAULT_NAKAS: NakaPoint[] = [
  {
    id: 'akhbarnagar',
    name: 'Akhbar Nagar',
    nameGu: 'અખબારનગર',
    nameHi: 'अखबारनगर',
    lat: 23.0637,
    lng: 72.5598,
    radiusKm: 3,
    active: true
  },
  {
    id: 'ghatlodia',
    name: 'Ghatlodia',
    nameGu: 'ઘાટલોડિયા',
    nameHi: 'घाटलोडिया',
    lat: 23.0641,
    lng: 72.5419,
    radiusKm: 3,
    active: true
  },
  {
    id: 'paldi',
    name: 'Paldi',
    nameGu: 'પાલડી',
    nameHi: 'पालडी',
    lat: 23.012,
    lng: 72.5625,
    radiusKm: 3,
    active: true
  },
  {
    id: 'palak',
    name: 'Palak',
    nameGu: 'પાલક',
    nameHi: 'पालक',
    lat: 23.05,
    lng: 72.548,
    radiusKm: 3,
    active: true
  },
  {
    id: 'gurukul',
    name: 'Gurukul',
    nameGu: 'ગુરુકુળ',
    nameHi: 'गुरुकुल',
    lat: 23.0462,
    lng: 72.5315,
    radiusKm: 3,
    active: true
  },
  {
    id: 'sarkhej',
    name: 'Sarkhej',
    nameGu: 'સરખેજ',
    nameHi: 'सरखेज',
    lat: 22.9877,
    lng: 72.4956,
    radiusKm: 4,
    active: true
  }
];
