// Jobs: which colonist works at which building. A colonist's job is saved as the tile their building stands on.
// Giving someone a job sends them walking from the airlock to the building; the building speeds up once they arrive.
import { roster, SPECIALTIES } from './colonists.js';
import { placed, siteKey, JOBS, BUILDINGS, isBestFit, BOOST, MEAL, MEAL_BEST, mealBonus } from './buildings.js';
import { sendToWork, sendHome, standAtWork } from '../world/workers.js';

export const hasJobs = type => !!JOBS[type];
export const jobSite = c => (c.job ? placed.find(p => siteKey(p) === c.job && p.state === 'done') || null : null);
export const assignedTo = site => roster.find(c => c.job === siteKey(site)) || null;
export const jobCount = () => roster.filter(c => jobSite(c)).length;
export const bestFitCount = () => roster.filter(c => { const s = jobSite(c); return s && isBestFit(s.type, c.specialty); }).length;

// Give a colonist a job at this building (or null to bring them home). Whoever worked there before goes home.
export function assign(colonist, site) {
  if (!site) {
    if (colonist.job) { colonist.job = null; sendHome(colonist); }
    return true;
  }
  if (!hasJobs(site.type) || site.state !== 'done') return false;
  const before = assignedTo(site);
  if (before === colonist) return true;
  if (!sendToWork(colonist, site)) return false;
  if (before) { before.job = null; sendHome(before); }
  colonist.job = siteKey(site);
  return true;
}

// After loading: put every worker back at their building (or clear jobs whose building is gone).
export function relinkJobs() {
  for (const c of roster) {
    if (c.job && placed.some(p => siteKey(p) === c.job && p.state !== 'done')) continue; // their building is being moved: they wait in the dome
    const site = jobSite(c);
    if (!site || !standAtWork(c, site)) c.job = null;
  }
}
// A building is being moved: whoever works there walks back to the dome, and keeps the job at the new spot.
export function moveJob(oldKey, site) {
  for (const c of roster) if (c.job === oldKey) { c.job = siteKey(site); sendHome(c); }
}
// It is finished (or back where it was): whoever has the job there walks over to it again.
export function returnToWork(site) {
  const c = assignedTo(site);
  if (c && site.worker !== c && !sendToWork(c, site)) c.job = null;
}

// Words for the job card.
export function jobLine(c) {
  const s = jobSite(c);
  return s ? `${JOBS[s.type].does} at the ${BUILDINGS[s.type].name}` : 'inside the dome';
}
export function fitNote(type, specialty) {
  if (type === 'canteen') return isBestFit(type, specialty)
    ? `A ${SPECIALTIES[specialty].name} knows what makes a healthy meal: every worker ${Math.round(MEAL_BEST * 100)}% faster`
    : `Cooks hot meals: every worker ${Math.round(MEAL * 100)}% faster`;
  const meal = mealBonus(), fed = meal ? ' (with hot meals from the Canteen)' : '';
  return isBestFit(type, specialty)
    ? `A ${SPECIALTIES[specialty].name} is perfect here: ${Math.round((BOOST.best + meal - 1) * 100)}% faster${fed}`
    : `Helps: ${Math.round((BOOST.any + meal - 1) * 100)}% faster${fed}`;
}
