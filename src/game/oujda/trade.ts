/** What the fifteen kinds of shops sell, and what it does for the player. Pure data. */
export interface Trade { item: string; price: number; /** health, armour, seconds of endless breath, wanted stars forgotten (new clothes, new number) */ heal?: number; armor?: number; run?: number; lose?: number; say: string }
export const TRADE: Trade[] = [
  { item: 'khobz w harcha', price: 12, heal: 25, say: 'Bssa7a! Skhoun mn lferran' },
  { item: 'atay b na3na3', price: 8, heal: 15, run: 60, say: 'Atay wajed, bssa7a' },
  { item: 'a first aid kit', price: 90, heal: 100, say: 'Lah ychafi' },
  { item: 'a new SIM card', price: 50, lose: 1, say: 'Nimero jdid, 7ta wa7ed ma y3erfek' },
  { item: 'a cold Oulma', price: 7, heal: 12, run: 30, say: 'Barda w mzyana' },
  { item: 'a haircut', price: 40, lose: 1, say: 'Na3iman!' },
  { item: 'a jellaba', price: 350, lose: 2, say: 'Jat 3lik ghzala' },
  { item: 'a karane sandwich', price: 10, heal: 35, say: 'Karane wejdiya, bssa7a' },
  { item: 'the newspaper', price: 5, say: 'L2akhbar dyal lyoum' },
  { item: 'a silver ring', price: 1200, say: 'Mabrouk 3lik' },
  { item: 'ka3b leghzal', price: 30, heal: 40, say: 'Ka3b leghzal, bssa7a' },
  { item: 'a work vest', price: 260, armor: 50, say: 'Hada s7i7, ma ytqette3ch' },
  { item: 'ras el hanout', price: 25, heal: 20, say: 'Ri7a dyal Oujda' },
  { item: 'a pair of belgha', price: 120, run: 120, say: 'Belgha jeld 7orr' },
  { item: 'running shoes', price: 600, run: 300, say: 'Daba jri kif bghiti' },
];
/** One line of news with every paper. */
export const NEWS = ['MC Oujda plays at the Stade d\'Honneur tonight', 'Police lose sight of you faster inside a house', 'Aim at a shopkeeper and the till opens, so do the sirens', 'Garages respray a car and drop its history', 'The old médina is best on foot or by scooter'];
