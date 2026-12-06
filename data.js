// UGAO SPACE — catalogue and Jagah Check, ported from the Unity project
// (Assets/UgaooSpace/Scripts/Data/Catalog.cs, PlantData.cs, PlanterData.cs, Logic/JagahCheck.cs).

export const FIT = { Good: 0, Slow: 1, Poor: 2 };
export const LIGHT = { Low: 'low', Bright: 'bright', Sun: 'sun' };
export const LIGHT_NAMES = { low: 'Low light', bright: 'Bright indirect light', sun: 'Direct sun' };
export const ROOMS = ['Living room', 'Bedroom', 'Balcony', 'Desk', 'Pooja corner'];
export const CARE = [ // index = CareTime enum: 0 Daily, 1 Weekly, 2 I forget
  { id: 0, label: 'Daily' }, { id: 1, label: 'Weekly' }, { id: 2, label: 'I forget' }];
export const SIZE_NAMES = ['S', 'M', 'L', 'XL'];
export const STAND = { price: 799, heightCm: 25 };
export const POTTING_MIX = 199;

// pot = the planter it is shown in on its card (and first opened with)
const P = (id, name, latin, blurb, low, bright, sun, care, water, petSafe, heights, prices, g6, g2, max, spread, jackie, pot) =>
  ({ id, name, latin, blurb, fit: { low, bright, sun }, care, water, petSafe, heights, prices, g6, g2, max, spread, jackie, pot });

export const PLANTS = [
  P('monstera', 'Monstera Deliciosa', 'Monstera deliciosa', 'Statement split-leaf plant for a bright corner beside the sofa.',
    FIT.Poor, FIT.Good, FIT.Slow, 1, 'water weekly', false, [45, 60, 90, 120], [499, 899, 1499, 2499], 0.5, 1.33, 250, 1.0, false, 'aged-stone'),
  P('birdofparadise', 'Bird of Paradise', 'Strelitzia nicolai', 'Tall paddle leaves that turn a bright corner into a tropical one.',
    FIT.Poor, FIT.Good, FIT.Good, 1, 'water weekly', false, [60, 90, 120, 150], [799, 1299, 1999, 2999], 0.15, 0.5, 300, 1.0, false, 'sand-concrete'),
  P('olive', 'Olive Tree', 'Olea europaea', 'Silvery little tree for a sunny balcony or your brightest window.',
    FIT.Poor, FIT.Slow, FIT.Good, 1, 'water weekly', true, [45, 70, 100, 140], [699, 1199, 1899, 2799], 0.08, 0.25, 250, 0.7, false, 'oat-matte'),
  P('snakeplant', 'Snake Plant', 'Dracaena trifasciata', 'Upright, almost unkillable. Happy in low light and forgiving of missed waterings.',
    FIT.Good, FIT.Good, FIT.Good, 0, 'water every 2–3 weeks', false, [30, 45, 65, 90], [349, 599, 999, 1599], 0.1, 0.3, 120, 0.45, true, 'charcoal-granite'),
  P('moneyplant', 'Money Plant', 'Epipremnum aureum', "India's favourite trailing plant. Grows on a moss stick or spills from a shelf.",
    FIT.Slow, FIT.Good, FIT.Slow, 1, 'water weekly', false, [25, 35, 50, 70], [249, 449, 799, 1199], 0.4, 1.2, 200, 0.9, true, 'terracotta'),
  P('zzplant', 'ZZ Plant', 'Zamioculcas zamiifolia', 'Glossy, structured and fine under office lights. Ideal if you forget to water.',
    FIT.Good, FIT.Good, FIT.Slow, 0, 'water every 2–3 weeks', false, [30, 45, 60, 80], [449, 749, 1199, 1799], 0.15, 0.4, 100, 0.7, true, 'forest-ceramic'),
  P('arecapalm', 'Areca Palm', 'Dypsis lutescens', 'Feathery, pet-safe palm that loves a bright balcony or window.',
    FIT.Poor, FIT.Good, FIT.Good, 2, 'water every 2–3 days', true, [60, 90, 120, 150], [599, 999, 1599, 2299], 0.2, 0.6, 250, 0.9, false, 'white-matte'),
  P('calathea', 'Calathea', 'Goeppertia orbifolia', 'Painted, pet-safe leaves for a soft-lit bedroom. Likes regular water.',
    FIT.Slow, FIT.Good, FIT.Poor, 2, 'water every 2–3 days', true, [30, 40, 55, 70], [449, 699, 1099, 1599], 0.15, 0.45, 90, 1.0, false, 'teak-bowl'),
];

export const PLANTERS = [
  { id: 'white-matte', name: 'White matte', style: 'Minimal', shape: 'cylinder', color: '#F1EEE6', drainage: true, price: 549, gloss: 0.1 },
  { id: 'terracotta', name: 'Terracotta', style: 'Earthy', shape: 'tapered', color: '#B8704F', drainage: true, price: 649, gloss: 0.05 },
  { id: 'forest-ceramic', name: 'Forest ceramic', style: 'Contemporary', shape: 'egg', color: '#24331F', drainage: true, price: 899, gloss: 0.6 },
  { id: 'teak-bowl', name: 'Teak bowl', style: 'Japandi', shape: 'bowl', color: '#B58E62', drainage: true, price: 749, gloss: 0.15 },
  { id: 'jute-basket', name: 'Jute basket', style: 'Bohemian', shape: 'basket', color: '#C9A77C', drainage: true, price: 499, gloss: 0.0 },
  { id: 'slate-glaze', name: 'Slate glaze', style: 'Modern', shape: 'cylinder', color: '#8E9CA3', drainage: false, price: 599, gloss: 0.7 },
  { id: 'aged-stone', name: 'Aged stone', style: 'Rustic', shape: 'round', color: '#B5AA92', drainage: true, price: 999, gloss: 0.0, finish: 'stone' },
  { id: 'sand-concrete', name: 'Sand concrete', style: 'Modern', shape: 'flared', color: '#CBC6BA', drainage: true, price: 1099, gloss: 0.0, finish: 'concrete' },
  { id: 'oat-matte', name: 'Oat matte', style: 'Minimal', shape: 'round', color: '#D9CFC3', drainage: true, price: 799, gloss: 0.05 },
  { id: 'charcoal-granite', name: 'Charcoal granite', style: 'Bold', shape: 'tall', color: '#2C2C2C', drainage: true, price: 1199, gloss: 0.2, finish: 'granite' },
];

export const diameterCm = size => [12, 16, 22, 28][Math.max(0, Math.min(3, size))];
export function planterHeightCm(planter, size) {
  const d = diameterCm(size);
  return { bowl: 0.55, egg: 0.95, basket: 0.85, round: 0.82, flared: 0.85, tall: 1.2 }[planter.shape] * d || d * 0.9;
}

const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));
/** Total height in cm (with planter) at a size after `years` (0..2). */
export function heightAt(p, size, years) {
  const h0 = p.heights[Math.max(0, Math.min(3, size))];
  const h6 = h0 * (1 + p.g6), h2 = h0 * (1 + p.g2);
  const h = years <= 0.5 ? lerp(h0, h6, years / 0.5) : lerp(h6, h2, (years - 0.5) / 1.5);
  return Math.min(h, Math.max(h0, p.max));
}

export const rupees = v => '₹' + Math.round(v).toLocaleString('en-IN');

export function spotName(q) { return `${ROOMS[q.room]} ${q.light === 'low' ? 'corner' : 'window corner'}`; }

/** Jagah Check — "will it live here?": light ≥ need && space ≥ height in 2 years && care ≤ your time → green. */
export function jagahCheck(plant, size, planter, stand, q, includeSwap = true) {
  const issues = [];
  const name = plant.name.split(' ')[0];
  const fit = plant.fit[q.light];
  if (fit === FIT.Poor) {
    if (q.light === 'low') issues.push([2, 10, `Too dark for ${name}`, 'It needs a brighter spot near a window.']);
    else issues.push([2, 10, `Too much sun for ${name}`, 'Direct sun will scorch the leaves.']);
  } else if (fit === FIT.Slow) {
    if (q.light === 'low') issues.push([1, 8, 'Will survive, grows slowly', 'Move it about 1 m closer to the window.']);
    else issues.push([1, 8, 'Will survive — a bit too much sun', 'Keep it 1 m back from the glass or behind a sheer curtain.']);
  }
  const extra = stand ? STAND.heightCm : 0;
  const hNow = heightAt(plant, size, 0) + extra, h2y = heightAt(plant, size, 2) + extra;
  if (hNow > q.clearance) issues.push([2, 9, 'Too tall for this spot', `Try size ${SIZE_NAMES[Math.max(0, size - 1)]} or remove the stand.`]);
  else if (h2y > q.clearance) {
    let months = 24;
    for (let m = 1; m <= 24; m++) if (heightAt(plant, size, m / 12) + extra > q.clearance) { months = m; break; }
    issues.push([1, 6, `Fits today, outgrows it in ~${months} months`, 'Pick a smaller size or a spot with more headroom.']);
  }
  const userTime = 2 - q.care;
  const gap = plant.care - userTime;
  if (gap >= 2) issues.push([2, 7, 'Too thirsty for your routine', `${name} wants water every 2–3 days.`]);
  else if (gap === 1) issues.push([1, 5, 'Needs a little more care than you planned', `Set a reminder: ${plant.water}.`]);
  if (planter && !planter.drainage) issues.push([1, 4, 'This planter has no drainage hole', 'Add a pebble layer or pick a pot with a hole.']);
  if (q.pets && !plant.petSafe) issues.push([1, 3, 'Lives here — keep it from pets & kids', 'Leaves are toxic if chewed. Use a stand or a high shelf.']);

  const v = { level: 0, headline: 'Happy here!', tip: 'Light, space and care all match. Guarantee unlocked.', notes: [] };
  if (issues.length) {
    issues.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
    [v.level, , v.headline, v.tip] = issues[0];
    v.notes = issues.slice(1).map(i => i[2]);
  }
  v.detail = `${LIGHT_NAMES[q.light]} · ${Math.round(Math.max(0, q.clearance - hNow))} cm free · ${plant.water}`;
  if (includeSwap && v.level > 0) {
    let best = null, bestScore = Infinity;
    const target = heightAt(plant, size, 0);
    for (const p of PLANTS) {
      if (p === plant) continue;
      const lvl = jagahCheck(p, size, planter, stand, q, false).level;
      if (lvl >= v.level) continue;
      const score = lvl * 1000 + Math.abs(heightAt(p, size, 0) - target);
      if (score < bestScore) { bestScore = score; best = p; }
    }
    if (best) {
      v.swapTo = best;
      v.swapReason = best.fit[q.light] === FIT.Good && q.light === 'low' ? 'loves low light'
        : best.care === 0 && q.care === 2 ? 'fine if you forget to water'
        : q.pets && best.petSafe ? 'pet-safe' : 'happier in this spot';
    }
  }
  return v;
}
