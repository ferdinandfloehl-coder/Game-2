export const MOVEMENT_SETTINGS = {
  hunterSpeed: { label: 'Jäger laufen', min: 2, max: 8, step: 0.1, value: 4.2, unit: 'Feld/s' },
  hunterLightSpeed: { label: 'Jäger mit Licht', min: 1, max: 8, step: 0.1, value: 3.4, unit: 'Feld/s' },
  ghostSpeed: { label: 'Geist im Dunkeln', min: 2, max: 9, step: 0.1, value: 4.8, unit: 'Feld/s' },
  ghostLitSpeed: { label: 'Geist im Licht', min: 1, max: 8, step: 0.1, value: 2.8, unit: 'Feld/s' },
  hunterTurn: { label: 'Jäger schwenken', min: 90, max: 1080, step: 15, value: 480, unit: '°/s' },
  ghostTurn: { label: 'Geist dreht sich', min: 90, max: 1080, step: 15, value: 540, unit: '°/s' },
};

export function normalizeMovement(settings) {
  return Object.fromEntries(Object.entries(MOVEMENT_SETTINGS).map(([name, rule]) => {
    const value = Number.isFinite(settings?.[name]) ? settings[name] : rule.value;
    const clamped = Math.max(rule.min, Math.min(rule.max, value));
    const stepped = rule.min + Math.round((clamped - rule.min) / rule.step) * rule.step;
    return [name, Number(stepped.toFixed(1))];
  }));
}

export const DASH_MODES = Object.freeze(['off', 'ghosts', 'all']);
export const DEFAULT_DASH_MODE = 'all';
export const DASH_COOLDOWN = 3.2;
