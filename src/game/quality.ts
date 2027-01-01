/** What each class of graphics card gets. The engine starts from the name of the card and steps down by itself when frames take too long. */
import { PEOPLE_QUALITY, PeopleQuality } from './peopleRig';

export type Tier = 'software' | 'low' | 'medium' | 'high';
export type QualityChoice = 'auto' | 'low' | 'medium' | 'high';

export interface Quality {
  tier: Tier;
  /** most pixels drawn per frame, and how far the resolution may fall to keep the frame rate */
  pixels: number; minRatio: number;
  /** ambient occlusion, bloom, depth of field and SMAA; without it the canvas is drawn directly, with MSAA if `msaa` */
  post: boolean; msaa: boolean;
  /** shadow map size (0 = none), half the width of the area it covers (m), and every how many frames it is redrawn */
  shadow: number; shadowArea: number; shadowEvery: number;
  /** facade texture layers (px), relief on walls, full or light surface shader */
  layers: number; relief: boolean; lite: boolean; anisotropy: number;
  /** how far city blocks, their fine detail, trees and lamps, parked cars are drawn (m) */
  blocks: number; detail: number; props: number; parked: number; lawn: boolean;
  /** how far cars keep all their parts (m) */
  cars: number;
  peds: number; traffic: number;
  people: PeopleQuality;
}

export const QUALITY: Record<Tier, Quality> = {
  software: { tier: 'software', pixels: 9e5, minRatio: 1, post: false, msaa: false, shadow: 0, shadowArea: 0, shadowEvery: 1, layers: 256, relief: false, lite: true, anisotropy: 1, blocks: 520, detail: 0, props: 110, parked: 70, lawn: false, cars: 20, peds: 14, traffic: 14, people: PEOPLE_QUALITY.low },
  low: { tier: 'low', pixels: 1.05e6, minRatio: 0.5, post: false, msaa: false, shadow: 1024, shadowArea: 42, shadowEvery: 3, layers: 512, relief: false, lite: true, anisotropy: 2, blocks: 620, detail: 90, props: 150, parked: 90, lawn: false, cars: 22, peds: 20, traffic: 16, people: PEOPLE_QUALITY.low },
  medium: { tier: 'medium', pixels: 1.9e6, minRatio: 0.55, post: false, msaa: true, shadow: 2048, shadowArea: 65, shadowEvery: 2, layers: 512, relief: true, lite: false, anisotropy: 4, blocks: 800, detail: 130, props: 210, parked: 130, lawn: true, cars: 32, peds: 30, traffic: 24, people: PEOPLE_QUALITY.medium },
  high: { tier: 'high', pixels: 3.7e6, minRatio: 0.6, post: true, msaa: true, shadow: 2048, shadowArea: 95, shadowEvery: 1, layers: 1024, relief: true, lite: false, anisotropy: 16, blocks: 1000, detail: 170, props: 270, parked: 170, lawn: true, cars: 48, peds: 42, traffic: 32, people: PEOPLE_QUALITY.high },
};

/** Guesses the class of a card from the name the browser reports. */
export function tierOf(gpu: string, touch = false): Tier {
  if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(gpu)) return 'software';
  const strong = /\brtx\b|gtx\s*(10[678]0|16\d0|[2-9]0[678]0)|titan|quadro rtx|radeon\s*(tm\s*)?(\(tm\)\s*)?(rx\s*(5[6-9]0|vega|[5-9]\d{3})|pro w|vii)|\barc(\(tm\))?\s*[ab]\d{3}|apple m\d/i.test(gpu);
  if (strong) return touch ? 'medium' : 'high';
  if (/intel.*\b(hd|uhd|gma|4 series)\b|intel(\(r\))?\s*graphics|mali|powervr|videocore|adreno[^\d]*[2-6]\d\d|geforce\s*(gt\b|g\d|9\d{3}|8\d{2}m|9[1-4]0m|[6-7]\d{2}m?|mx1)|radeon[^\d]*(hd|r[2-7]\b|[3-8]\d{3}[mg]\b)/i.test(gpu)) return 'low';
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
  return { quality: QUALITY[gl ? tierOf(gpu, matchMedia('(pointer: coarse)').matches) : 'software'], fixed: false, gpu };
}
