// Builds data/kenya-locations.json from the open-source "kenya-locations" package
// (data from IEBC and KNBS). Run once with: node scripts/build-locations.mjs
import * as ns from 'kenya-locations';
import fs from 'node:fs';

const KL = { ...ns, ...(ns.default || {}) };
const need = ['getCounties', 'getSubCountiesInCounty', 'getLocalitiesInCounty', 'getAreasInCounty'];
const missing = need.filter(n => typeof KL[n] !== 'function');
if (missing.length) {
  console.error('This version of kenya-locations does not have:', missing.join(', '));
  console.error('It has:', Object.keys(KL).join(', '));
  process.exit(1);
}

// The package accepts a county code or name: try the code first, then the name.
const forCounty = (fn, c) => {
  try { const r = fn(c.code); if (r && r.length) return r; } catch (e) { /* try the name */ }
  try { return fn(c.name) || []; } catch (e) { return []; }
};
const uniqSorted = list => [...new Set(list.map(s => String(s).trim()).filter(Boolean))]
  .sort((a, b) => a.localeCompare(b));

const counties = KL.getCounties().map(c => {
  const areas = forCounty(KL.getAreasInCounty, c);
  const localities = forCounty(KL.getLocalitiesInCounty, c).map(l => ({
    name: l.name,
    areas: uniqSorted(areas.filter(a => a.locality === l.name).map(a => a.name))
  }));
  return {
    code: c.code,
    name: c.name,
    subCounties: uniqSorted(forCounty(KL.getSubCountiesInCounty, c).map(s => s.name)),
    localities: localities.sort((a, b) => a.name.localeCompare(b.name))
  };
}).sort((a, b) => a.name.localeCompare(b.name));

fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/kenya-locations.json', JSON.stringify({ counties }));

const sum = f => counties.reduce((t, c) => t + f(c), 0);
console.log('Counties:', counties.length);
console.log('Sub-counties (districts):', sum(c => c.subCounties.length));
console.log('Locations (localities):', sum(c => c.localities.length));
console.log('Sub-locations (areas):', sum(c => c.localities.reduce((t, l) => t + l.areas.length, 0)));
if (counties.length !== 47) console.warn('Warning: expected 47 counties.');