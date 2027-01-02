/** What each class of graphics card gets. The engine starts from the name of the card and steps down by itself when frames take too long. */
import { PEOPLE_QUALITY, PeopleQuality } from './peopleRig';

export type Tier = 'software' | 'mini' | 'low' | 'medium' | 'high';
export type QualityChoice = 'auto' | 'low' | 'medium' | 'high';

export interface Quality {
  tier: Tier;
  /** most pixels drawn per frame, and how far the resolution may fall to keep the frame rate */
  pixels: number; minRatio: number;
  /** bloom, lens and SMAA, with ambient occlusion if `ao`; without it the canvas is drawn directly, smoothed by MSAA */
  post: boolean; ao: boolean;
  /** shadow map size (0 = none), how soft its edges are (texels), half the width of the area it covers (m), and every how many frames it is redrawn */
  shadow: number; soft: number; shadowArea: number; shadowEvery: number;
  /** facade texture layers (px), relief on walls, full or light surface shader */
  layers: number; relief: boolean; lite: boolean; anisotropy: number;
  /** how far windows, doors and shops are real geometry (m, 0 = pictures only) */
  kit: number;
  /** how far one can look into the shops (m) */
  rooms: number;
  /** how far city blocks, their fine detail, trees and lamps, parked cars are drawn (m) */
  blocks: number; detail: number; props: number; parked: number; lawn: boolean;
  /** how far cars keep all their parts (m) */
  cars: number;
  /** how far the people inside cars are drawn (m) */
  drivers: number;
  peds: number; traffic: number;
  /** the driver's mirror is redrawn every how many frames (0 = plain glass) */
  mirror: number;
  people: PeopleQuality;
}

export const QUALITY: Record<Tier, Quality> = {
  software: { tier: 'software', mirror: 6, pixels: 5e5, minRatio: 0.6, post: false, ao: false, shadow: 0, soft: 1, shadowArea: 0, shadowEvery: 1, layers: 256, relief: false, lite: true, anisotropy: 1, kit: 0, rooms: 0, blocks: 520, detail: 0, props: 110, parked: 70, lawn: false, cars: 20, drivers: 14, peds: 14, traffic: 14, people: PEOPLE_QUALITY.low },
  mini: { tier: 'mini', mirror: 0, pixels: 7e5, minRatio: 0.7, post: false, ao: false, shadow: 0, soft: 1, shadowArea: 0, shadowEvery: 1, layers: 512, relief: false, lite: true, anisotropy: 2, kit: 14, rooms: 9, blocks: 460, detail: 60, props: 110, parked: 60, lawn: false, cars: 16, drivers: 12, peds: 16, traffic: 10, people: PEOPLE_QUALITY.low },
  low: { tier: 'low', mirror: 5, pixels: 1.15e6, minRatio: 0.7, post: false, ao: false, shadow: 1024, soft: 1.2, shadowArea: 38, shadowEvery: 3, layers: 512, relief: false, lite: true, anisotropy: 4, kit: 20, rooms: 14, blocks: 620, detail: 90, props: 150, parked: 90, lawn: false, cars: 22, drivers: 20, peds: 26, traffic: 16, people: PEOPLE_QUALITY.low },
  medium: { tier: 'medium', mirror: 3, pixels: 1.9e6, minRatio: 0.7, post: true, ao: false, shadow: 2048, soft: 1.8, shadowArea: 60, shadowEvery: 2, layers: 512, relief: true, lite: false, anisotropy: 8, kit: 34, rooms: 22, blocks: 800, detail: 130, props: 210, parked: 130, lawn: true, cars: 32, drivers: 36, peds: 36, traffic: 24, people: PEOPLE_QUALITY.medium },
  high: { tier: 'high', mirror: 2, pixels: 3.7e6, minRatio: 0.7, post: true, ao: true, shadow: 4096, soft: 2.4, shadowArea: 95, shadowEvery: 1, layers: 1024, relief: true, lite: false, anisotropy: 16, kit: 52, rooms: 32, blocks: 1000, detail: 170, props: 270, parked: 170, lawn: true, cars: 48, drivers: 60, peds: 42, traffic: 32, people: PEOPLE_QUALITY.high },
};

/** Guesses the class of a card from the name the browser reports. Phones start low: that looks nearly the same on a small screen, stays cool and fits their memory. */
export function tierOf(gpu: string, touch = false): Tier {
  if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(gpu)) return 'software';
  if (touch) return 'low';
  const strong = /\brtx\b|gtx\s*(10[678]0|16\d0|[2-9]0[678]0)|titan|quadro rtx|radeon\s*(tm\s*)?(\(tm\)\s*)?(rx\s*(5[6-9]0|vega|[5-9]\d{3})|pro w|vii)|\barc(\(tm\))?\s*[ab]\d{3}|apple m\d/i.test(gpu);
  if (strong) return 'high';
  if (/intel.*\b(hd|uhd|gma|iris|4 series)\b|intel(\(r\))?\s*graphics|radeon(\s*\(tm\))?\s*(vega\s*\d*\s*)?graphics|mali|powervr|videocore|adreno[^\d]*[2-6]\d\d|geforce\s*(gt\b|g\d|9\d{3}|8\d{2}m|9[1-4]0m|[6-7]\d{2}m?|mx1)|radeon[^\d]*(hd|r[2-7]\b|[3-8]\d{3}[mg]\b)/i.test(gpu)) return 'low';
  return 'medium';
}

const KEY = 'gta7-quality';
export function savedChoice(): QualityChoice {
  try { const v = localStorage.getItem(KEY); return v === 'low' || v === 'medium' || v === 'high' ? v : 'auto'; } catch { return 'auto'; }
}
export function saveChoice(c: QualityChoice) { try { localStorage.setItem(KEY, c); } catch { /* private window */ } }

/** `?quality=` wins, then the choice in the settings panel, then the card. */
export function detectQuality(): { quality: Quality; fixed: boolean; gpu: string } {
  const gl = document.createElement('canvas').getContext('webgl2'); let gpu = '';
  if (gl) { const ext = gl.getExtension('WEBGL_debug_renderer_info'); gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); gl.getExtension('WEBGL_lose_context')?.loseContext(); }
  const forced = new URLSearchParams(window.location.search).get('quality') ?? savedChoice();
  if (Object.hasOwn(QUALITY, forced)) return { quality: QUALITY[forced as Tier], fixed: true, gpu };
  const touch = matchMedia('(pointer: coarse)').matches, memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  let tier: Tier = gl ? tierOf(gpu, touch) : 'software';
  if (touch && memory <= 2 && tier === 'low') tier = 'mini';
  return { quality: QUALITY[tier], fixed: false, gpu };
}
