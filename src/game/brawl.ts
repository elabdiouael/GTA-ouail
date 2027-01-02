/** Fist fights: which blow comes next, when it lands, and how somebody who hits back thinks. Pure code. */
export type Blow = 'jab' | 'jab2' | 'cross' | 'hook' | 'hook2' | 'left' | 'kick' | 'frontkick' | 'roundhouse';
const COMBO: Blow[][] = [['jab', 'cross', 'hook', 'frontkick'], ['jab2', 'cross', 'left', 'roundhouse'], ['jab', 'jab2', 'hook2', 'kick']];
const KICKS: Blow[] = ['kick', 'frontkick', 'roundhouse'];
export const isKick = (b: Blow) => KICKS.includes(b);
/** Hip to hip, m: where a blow lands best. */
export const REACH = { fist: 0.82, foot: 1.0, slack: 0.5 };
export const reachOf = (b: Blow) => (isKick(b) ? REACH.foot : REACH.fist);

/** Close by: fists in short series with a kick at the end. Further off or on the run: a kick that covers the distance. */
export function nextBlow(step: number, dist: number, speed: number, rnd: number): Blow {
  if (dist > 1.75 || speed > 5.5) return rnd < 0.6 ? 'frontkick' : 'kick';
  return COMBO[Math.floor(rnd * 2.999)][step % 4];
}

/** A blow on its way: seconds since it began, when it lands, when the body is free again. */
export interface Swing { blow: Blow; t: number; at: number; end: number; landed: boolean }
export const swing = (blow: Blow, at: number, end: number): Swing => ({ blow, t: 0, at, end, landed: false });
/** Speed towards the target so that the blow arrives at the right distance. */
export const lunge = (s: Swing, dist: number) => { const left = s.at - s.t; return left < 0.02 ? 0 : Math.max(-1.5, Math.min(isKick(s.blow) ? 5 : 4, (dist - reachOf(s.blow)) / left)); };

export interface Seen { dist: number; /** a blow is coming */ danger: boolean; /** 0..1 */ health: number; /** nobody else is hitting right now */ turn: boolean; /** the other one is on the ground or gone */ over: boolean }
export interface Want { ahead: number; side: number; guard: boolean; blow: Blow | null; quit: 'no' | 'calm' | 'flee' }
/** Somebody who does not run away. `nerve` 0..1: how soon he strikes, how well he covers his face, and when he has had enough. */
export class Brawler {
  private wait = 0.7; private cover = 0; private step = 0; private way: 1 | -1; private turnIn = 2; private asked = false; private bored = 0; private fear = false;
  constructor(readonly nerve: number, private rnd: () => number = Math.random) { this.way = rnd() < 0.5 ? 1 : -1; }
  /** was hit: guard up, strike back a little later */
  hurt() { this.wait = Math.max(this.wait, 0.3 + this.rnd() * 0.4); if (this.rnd() < 0.3 + this.nerve * 0.4) this.cover = 0.6 + this.rnd() * 0.6; }
  /** a blow on the arms: they do not hold for ever, and a kick goes through */
  jarred(hard: boolean) { this.cover = hard ? 0 : this.cover - 0.4; }
  get guarding() { return this.cover > 0; }
  think(dt: number, s: Seen): Want {
    const w: Want = { ahead: 0, side: 0, guard: false, blow: null, quit: 'no' }; this.wait -= dt; this.cover -= dt; this.turnIn -= dt;
    this.bored = s.over || s.dist > 9 ? this.bored + dt : 0; if (this.bored > (s.over ? 1.6 : 5) || s.dist > 22) { w.quit = 'calm'; return w; }
    if (!this.fear && s.health < 0.3) { this.fear = true; if (this.rnd() > this.nerve) { w.quit = 'flee'; return w; } }
    if (s.danger && !this.asked) { this.asked = true; if (this.rnd() < 0.15 + this.nerve * 0.45) this.cover = 0.45 + this.rnd() * 0.35; } else if (!s.danger) this.asked = false;
    if (this.turnIn < 0) { this.turnIn = 1.2 + this.rnd() * 2.4; this.way = this.rnd() < 0.5 ? 1 : -1; }
    w.guard = this.cover > 0; if (s.over) { w.ahead = s.dist < 1.6 ? -0.5 : 0; return w; }
    const near = s.turn ? 1.2 : 2.3, gap = s.dist - near;
    w.ahead = gap > 0.12 ? Math.min(s.dist > 4 ? 4.6 : 2.3, 0.7 + gap * 2) : gap < -0.3 ? -1.1 : 0; if (s.dist < 3.2) w.side = this.way * (s.turn ? 0.45 : 0.8); if (w.guard) { w.ahead *= 0.4; w.side *= 0.5; }
    if (s.turn && this.wait <= 0 && !w.guard && s.dist < 1.75) {
      w.blow = nextBlow(this.step++, s.dist, 0, this.rnd()); const more = this.step % 4 !== 0 && this.rnd() < 0.35 + this.nerve * 0.35; this.wait = more ? 0.12 : 0.7 + this.rnd() * (1.5 - this.nerve);
    }
    return w;
  }
}
