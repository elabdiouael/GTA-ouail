import { oujda } from './oujda/oujdaWorld';
import { DeliverableVehicleSpec, DistrictInfo, GarageSpec, MissionDef } from './types';

/** Place du 16 Août, beside the clock tower */
export const OUJDA_SPAWN = { x: 201.4, z: 2085.6 };

export const DELIVERABLE_VEHICLES: DeliverableVehicleSpec[] = [
  {
    id: 'del_taxi',
    name: 'Petit Taxi Oujda',
    brand: 'petit_taxi',
    kind: 'taxi',
    price: 1500,
    colorHex: 0xd91b24,
    maxSpeed: 56,
    accel: 25,
    handling: 3.35,
    tag: 'Agile Moroccan City Icon',
  },
  {
    id: 'del_g63',
    name: 'Mercedes-AMG G63',
    brand: 'g63',
    kind: 'suv',
    price: 8500,
    colorHex: 0x11151e,
    maxSpeed: 56,
    accel: 24,
    handling: 2.6,
    tag: 'Biturbo V8 Luxury Off-Road',
  },
  {
    id: 'del_police',
    name: 'Dodge Charger Police',
    brand: 'charger_police',
    kind: 'police',
    price: 12000,
    colorHex: 0x0f172a,
    maxSpeed: 62,
    accel: 28,
    handling: 2.85,
    tag: 'Interceptor + Working Siren',
  },
  {
    id: 'del_porsche',
    name: 'Porsche 911 GT3 RS',
    brand: 'porsche',
    kind: 'hypercar',
    price: 15000,
    colorHex: 0xdce3eb,
    maxSpeed: 66,
    accel: 29,
    handling: 3.35,
    tag: 'Track Aero Precision',
  },
  {
    id: 'del_swat',
    name: 'SWAT Tactical G-Unit',
    brand: 'swat_suv',
    kind: 'swat',
    price: 18000,
    colorHex: 0x141a24,
    maxSpeed: 58,
    accel: 26,
    handling: 2.7,
    tag: 'Armored Heavy Rammer',
  },
  {
    id: 'del_ferrari',
    name: 'Ferrari SF90 Stradale',
    brand: 'ferrari',
    kind: 'hypercar',
    price: 22000,
    colorHex: 0xd9141e,
    maxSpeed: 71,
    accel: 31,
    handling: 3.15,
    tag: '1000HP V8 Hybrid',
  },
  {
    id: 'del_lambo',
    name: 'Lamborghini Revuelto V12',
    brand: 'lamborghini',
    kind: 'hypercar',
    price: 25000,
    colorHex: 0xff5a00,
    maxSpeed: 72,
    accel: 32,
    handling: 3.05,
    tag: 'Flagship V12 Hypercar',
  },
  {
    id: 'del_heli',
    name: 'Airbus H160 VIP',
    brand: 'h160_heli',
    kind: 'helicopter',
    price: 28000,
    colorHex: 0x121c2e,
    maxSpeed: 62,
    accel: 20,
    handling: 2.35,
    tag: 'Executive Twin-Turbine',
  },
  {
    id: 'del_bugatti',
    name: 'Bugatti Chiron Super Sport',
    brand: 'bugatti',
    kind: 'hypercar',
    price: 35000,
    colorHex: 0x0e54c4,
    maxSpeed: 78,
    accel: 35,
    handling: 3.0,
    tag: 'Quad-Turbo W16 · 280+ KM/H',
  },
  { id: 'del_s600', name: 'Mercedes S600', brand: 's600', kind: 'sedan', price: 12000, colorHex: 0x3a3f45, maxSpeed: 64, accel: 25, handling: 2.8, tag: 'V12 Boulevard Boss' },
  { id: 'del_phantom', name: 'Rolls Phantom', brand: 'phantom', kind: 'sedan', price: 28000, colorHex: 0x1b1d22, maxSpeed: 62, accel: 23, handling: 2.4, tag: 'Wedding Convoy King' },
  { id: 'del_grand_taxi', name: 'Grand Taxi 240', brand: 'grand_taxi', kind: 'taxi', price: 2500, colorHex: 0xe9e4d4, maxSpeed: 47, accel: 16, handling: 2.7, tag: 'Six Seats, One Legend' },
  { id: 'del_scooter', name: 'Mobylette', brand: 'scooter', kind: 'moto', price: 600, colorHex: 0xa01818, maxSpeed: 30, accel: 15, handling: 3.9, tag: 'Fits Every Medina Alley' },
  { id: 'del_triporteur', name: 'Triporteur', brand: 'triporteur', kind: 'moto', price: 900, colorHex: 0x1d5fa8, maxSpeed: 21, accel: 9, handling: 2.6, tag: 'Souk Delivery Workhorse' },
  { id: 'del_pickup', name: 'Pickup 4x4', brand: 'pickup', kind: 'pickup', price: 6000, colorHex: 0xa9adb3, maxSpeed: 50, accel: 20, handling: 2.6, tag: 'Eastern Plateau Hauler' },
  { id: 'del_van', name: 'Fourgonnette', brand: 'van', kind: 'van', price: 4500, colorHex: 0xf2f3f4, maxSpeed: 44, accel: 15, handling: 2.4, tag: 'Panel Van' },
  { id: 'del_bus', name: 'Toubis Oujda', brand: 'bus', kind: 'bus', price: 14000, colorHex: 0x1f6f4a, maxSpeed: 32, accel: 9, handling: 1.5, tag: 'Eleven Metres of City Bus' },
  { id: 'del_truck', name: 'Camion', brand: 'truck', kind: 'truck', price: 11000, colorHex: 0x2f6f9f, maxSpeed: 34, accel: 10, handling: 1.8, tag: 'Heavy Cargo Truck' },
  { id: 'del_bugatti', name: 'Bugatti Chiron', brand: 'bugatti', kind: 'hypercar', price: 40000, colorHex: 0x0e54c4, maxSpeed: 78, accel: 35, handling: 3.0, tag: 'W16 Top Speed Record' },
];

/** Checkpoints at street level are moved onto the nearest street once the city has loaded; `y` > 0 is a ring in the air. */
export const MISSIONS: MissionDef[] = [
  {
    id: 'oujda_rallye',
    title: 'Rallye dyal Oujda',
    objective: 'Suivi l GPS: Medina, Gare, Theatre, Stade d\'Honneur w rje3 l Place du 16 Aout',
    type: 'race',
    checkpoints: [
      { x: 393.6, y: 0, z: 2529.3, radius: 26 },
      { x: -530.9, y: 0, z: 2318.6, radius: 18 },
      { x: -1116.8, y: 0, z: 2573.7, radius: 18 },
      { x: -1476, y: 0, z: 4580, radius: 20 },
      { x: 201.4, y: 0, z: 2085.6, radius: 18 },
    ],
    reward: 45000,
    wantedOnStart: 0,
  },
  {
    id: 'oujda_souk',
    title: 'Colis dyal Souk El Fellah',
    objective: 'Jib l colis mn Souk El Fellah w hreb bih l Place Jeddah',
    type: 'heist',
    checkpoints: [
      { x: 1162.6, y: 0, z: 2351.8, radius: 16 },
      { x: 668.2, y: 0, z: 2429.5, radius: 16 },
      { x: 128.2, y: 0, z: 1908.2, radius: 18 },
    ],
    reward: 60000,
    wantedOnStart: 2,
  },
  {
    id: 'oujda_sma',
    title: 'Oujda mn Sma',
    objective: 'Rkeb l Airbus H160 w dwez mn l halaqat: Medina, Parc Lalla Aicha, Stade d\'Honneur, Gare',
    type: 'recon',
    checkpoints: [
      { x: 396, y: 48, z: 2500, radius: 24 },
      { x: 1105, y: 44, z: 3200, radius: 26 },
      { x: -1561, y: 62, z: 4669, radius: 28 },
      { x: -660, y: 46, z: 2240, radius: 26 },
      { x: 201, y: 52, z: 2086, radius: 24 },
    ],
    reward: 50000,
    wantedOnStart: 0,
  },
  {
    id: 'oujda_gare',
    title: 'Serqa dyal l Gare',
    objective: 'Chedd l valise mn l Gare, hreb l Parc Lalla Aicha w khebbi tomobil f Hay Al Qods',
    type: 'heist',
    checkpoints: [
      { x: -531, y: 0, z: 2319, radius: 16 },
      { x: 902, y: 0, z: 3182, radius: 18 },
      { x: -1097, y: 0, z: 4280, radius: 18 },
    ],
    reward: 85000,
    wantedOnStart: 3,
  },
  {
    id: 'oujda_lil',
    title: 'Sprint dyal Lil',
    objective: 'Mn Place Ziri l Bab Sidi Abdelwahab, mn b3d l Hopital El Farabi w Theatre Mohammed VI',
    type: 'race',
    checkpoints: [
      { x: -82, y: 0, z: 1242, radius: 18 },
      { x: 668, y: 0, z: 2429, radius: 18 },
      { x: 284, y: 0, z: 2962, radius: 18 },
      { x: -1117, y: 0, z: 2574, radius: 18 },
    ],
    reward: 40000,
    wantedOnStart: 0,
  },
];

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NOWHERE: DistrictInfo = { id: 'oujda', name: 'Oujda', subtitle: 'Capitale de l\'Oriental' };
/** The best-known place near a point. */
export function getDistrictAt(x: number, z: number): DistrictInfo {
  if (!oujda) return NOWHERE;
  const p = oujda.nearestPlace(x, z);
  return { id: `oujda:${oujda.places.indexOf(p)}`, name: p.name, subtitle: p.subtitle };
}

/** Workshops that repair and repaint; they come with the city. */
export const garages = (): GarageSpec[] => oujda?.garages ?? [];

/** Ground height; level ground until the city has loaded. */
export const groundHeightAt = (x: number, z: number): number => (oujda ? oujda.heightAt(x, z) : 0);
