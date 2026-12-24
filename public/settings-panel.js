import { DASH_MODES, DEFAULT_DASH_MODE, MOVEMENT_SETTINGS, normalizeMovement } from './movement.js';
import { WORLD_SETTING_GROUPS, normalizeWorldSettings } from './world-settings.js';

const format = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });

export function createSettingsPanel(read, save) {
  const panel = document.getElementById('match-settings');
  const fields = document.getElementById('settings-fields');
  const trigger = document.getElementById('open-settings');
  const close = document.getElementById('close-settings');
  const dashMode = document.getElementById('dash-mode');
  const status = document.getElementById('settings-status');
  const inputs = new Map();

  function addGroup(title, rules, category) {
    const group = document.createElement('fieldset');
    group.className = 'settings-group';
    const legend = document.createElement('legend');
    legend.textContent = title;
    group.append(legend);

    for (const [name, rule] of Object.entries(rules)) {
      const field = document.createElement('div');
      field.className = 'settings-field';
      const label = document.createElement('label');
      const input = document.createElement('input');
      const output = document.createElement('output');
      input.id = 'setting-' + name;
      input.type = 'range';
      input.min = rule.min;
      input.max = rule.max;
      input.step = rule.step;
      label.htmlFor = input.id;
      label.textContent = rule.label;
      output.setAttribute('for', input.id);
      function update(value) {
        let text = format.format(value) + ' ' + rule.unit;
        if (rule.off && value === 0) text = 'Aus';
        if (name === 'roundSeconds') text = Math.floor(value / 60) + ':' + String(value % 60).padStart(2, '0') + ' min';
        output.textContent = text;
        input.setAttribute('aria-valuetext', text);
      }
      input.addEventListener('input', () => update(input.valueAsNumber));
      field.append(label, output, input);
      group.append(field);
      inputs.set(name, { input, update, category });
    }
    fields.append(group);
  }

  for (const [title, rules] of Object.entries(WORLD_SETTING_GROUPS)) addGroup(title, rules, 'world');
  addGroup('Laufen und Schwenken', MOVEMENT_SETTINGS, 'movement');
  inputs.get('sprintBoost').input.closest('fieldset').append(dashMode.closest('.dash-setup'));

  function load(settings = {}) {
    const values = {
      ...normalizeMovement(settings.movement),
      ...normalizeWorldSettings(settings.world),
    };
    for (const [name, { input, update }] of inputs) {
      input.value = values[name];
      update(values[name]);
    }
    dashMode.value = DASH_MODES.includes(settings.dashMode) ? settings.dashMode : DEFAULT_DASH_MODE;
  }

  trigger.addEventListener('click', () => {
    load(read());
    status.hidden = true;
    panel.showModal();
    fields.scrollTop = 0;
  });
  close.addEventListener('click', () => panel.close());
  document.getElementById('reset-settings').addEventListener('click', () => load());
  document.getElementById('settings-form').addEventListener('submit', event => {
    event.preventDefault();
    const settings = { movement: {}, world: {}, dashMode: dashMode.value };
    for (const [name, { input, category }] of inputs) settings[category][name] = input.valueAsNumber;
    settings.movement = normalizeMovement(settings.movement);
    settings.world = normalizeWorldSettings(settings.world);
    if (save(settings)) panel.close();
    else {
      status.textContent = 'Warte, bis das iPad wieder mit dem Raum verbunden ist.';
      status.hidden = false;
    }
  });

  return panel;
}
