export const WORLD_SETTING_GROUPS = {
  'Geister-Leben': {
    ghostHealthSolo: { label: 'Startleben mit einem Geist', min: 10, max: 250, step: 5, value: 100, unit: 'LP' },
    ghostHealthDuo: { label: 'Startleben pro Geist bei zwei Geistern', min: 10, max: 250, step: 5, value: 75, unit: 'LP' },
  },
  'Taschenlampe': {
    beamRange: { label: 'Reichweite', min: 2, max: 14, step: 0.1, value: 5.5, unit: 'Feld' },
    beamWidth: { label: 'Lichtkegelbreite', min: 12, max: 110, step: 1, value: 57, unit: '°' },
    beamDrain: { label: 'Akkuverbrauch', min: 4, max: 38, step: 1, value: 16, unit: '%/s' },
    reviveSeconds: { label: 'Anstrahlzeit zur Wiederbelebung', min: 0.3, max: 6, step: 0.1, value: 1.1, unit: 's' },
  },
  'Geist – Radien und Packreichweite': {
    alertFar: { label: 'Warnradius außen', min: 2, max: 16, step: 0.1, value: 6.5, unit: 'Feld' },
    alertNear: { label: 'Alarmradius innen', min: 1, max: 12, step: 0.1, value: 3.4, unit: 'Feld' },
    grabRange: { label: 'Reichweite beim Packen', min: 0.6, max: 2.8, step: 0.05, value: 1.3, unit: 'Feld' },
  },
  'Geist – Packen und Dash': {
    grabCooldown: { label: 'Pause zwischen Griffen', min: 0.6, max: 6, step: 0.1, value: 2.5, unit: 's' },
    sprintBoost: { label: 'Tempo beim Dash', min: 1.4, max: 3.4, step: 0.1, value: 2.6, unit: '×' },
    sprintDuration: { label: 'Dauer des Dashs', min: 0.12, max: 0.65, step: 0.01, value: 0.24, unit: 's' },
    sprintCooldown: { label: 'Pause zwischen Dashs', min: 1, max: 9, step: 0.1, value: 3.2, unit: 's' },
  },
  'Runde und Gewitter': {
    roundSeconds: { label: 'Rundendauer', min: 30, max: 600, step: 15, value: 180, unit: 's' },
    lightningEvery: { label: 'Blitze im Schnitt alle', min: 0, max: 80, step: 5, value: 25, unit: 's', off: true },
    lightningDuration: { label: 'Dauer eines Blitzes', min: 0.2, max: 1.4, step: 0.05, value: 0.45, unit: 's' },
  },
};

export function normalizeWorldSettings(settings) {
  const values = {};
  for (const group of Object.values(WORLD_SETTING_GROUPS)) {
    for (const [name, rule] of Object.entries(group)) {
      const value = Number.isFinite(settings?.[name]) ? settings[name] : rule.value;
      const clamped = Math.max(rule.min, Math.min(rule.max, value));
      const stepped = rule.min + Math.round((clamped - rule.min) / rule.step) * rule.step;
      values[name] = Number(stepped.toFixed(2));
    }
  }
  values.alertFar = Math.max(values.alertFar, Number((values.alertNear + 0.5).toFixed(1)));
  return values;
}
