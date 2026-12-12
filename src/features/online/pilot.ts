// The supervised pilot is local only. No persistence, outbound requests or identity.
export const events = [
  'entry_seen', 'trial_started', 'trial_reaction_seen', 'registration_started',
  'registration_succeeded', 'first_plant_created', 'first_care_confirmed', 'return_seen',
] as const;

const seen = new Set<string>();
export function pilotEvent(name: typeof events[number]) {
  if (import.meta.env.VITE_LOCAL_PILOT !== '1' || !['127.0.0.1', 'localhost'].includes(location.hostname)) return;
  if (!events.includes(name) || seen.has(name)) return;
  seen.add(name);
  const locale = document.querySelector('.bv-online')?.getAttribute('lang') === 'ru' ? 'ru' : 'en';
  window.dispatchEvent(new CustomEvent('bloomverse:pilot', { detail: { name, locale, ms: Math.floor(performance.now()) } }));
}
