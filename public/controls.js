export const HUNTER_COLORS = ['#7ada48', '#f7cf46', '#62b2ff', '#fc6978'];
export const GHOST_COLORS = ['#bd9bff', '#ff8b9b'];

const hunterKeys = [
  ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyF'],
  ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ShiftRight'],
  ['KeyT', 'KeyG', 'KeyB', 'KeyH', 'KeyY'],
  ['KeyI', 'KeyJ', 'KeyK', 'KeyL', 'KeyO'],
];
const ghostKeys = ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space'];
const ghostAlt = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'];

export function createControls(container, template, role, index, changed, { dashEnabled, onDash }) {
  const keys = new Set();
  const pointerEvents = new AbortController();
  const listener = { signal: pointerEvents.signal };
  const isHost = role === 'host';
  const colors = isHost ? HUNTER_COLORS : [GHOST_COLORS[index]];

  function read() {
    return players.map(({ vector, pressed, layout, alternate, keyboardAction, action: button }) => {
      const [up, left, down, right, action] = layout;
      const isPressed = key => keys.has(key) || Boolean(alternate && keys.has(alternate[layout.indexOf(key)]));
      const x = Number(isPressed(right)) - Number(isPressed(left));
      const y = Number(isPressed(down)) - Number(isPressed(up));
      const length = Math.max(1, Math.hypot(x, y));
      return {
        x: vector.x || vector.y ? vector.x : x / length,
        y: vector.x || vector.y ? vector.y : y / length,
        action: !button.disabled && (pressed || keyboardAction || isPressed(action)),
      };
    });
  }

  function publish() {
    const values = read();
    players.forEach((player, id) => player.action.classList.toggle('active', values[id].action));
    changed(values);
  }

  container.replaceChildren();
  const players = colors.map((color, id) => {
    const panel = template.content.firstElementChild.cloneNode(true);
    const name = isHost ? 'Jäger ' + (id + 1) : 'Geist ' + (index + 1);
    const actionName = isHost ? 'Licht' : 'Packen';
    panel.style.setProperty('--control', color);
    panel.querySelector('.player-name').textContent = name;
    const actionLabel = panel.querySelector('.action-name');
    actionLabel.textContent = actionName;
    actionLabel.hidden = isHost;
    const buttonCharge = panel.querySelector('.button-charge');
    buttonCharge.hidden = !isHost;
    if (isHost) {
      panel.querySelector('.control-status').classList.add('visually-hidden');
    }
    panel.querySelector('.range-legend').hidden = isHost;
    const cornerWarning = panel.querySelector('.corner-warning');

    const stick = panel.querySelector('.joystick');
    const knob = stick.firstElementChild;
    const action = panel.querySelector('.action');
    action.setAttribute('aria-label', name + ' · ' + (isHost ? 'Taschenlampe halten' : 'Packen'));
    const dashButton = panel.querySelector('.dash');
    const dash = dashEnabled ? dashButton : null;
    const dashValue = dash?.querySelector('.dash-value');
    if (dash) {
      dash.hidden = false;
      panel.classList.add('has-dash');
      dash.setAttribute('aria-label', name + ' · Dash');
      dash.setAttribute('aria-keyshortcuts', 'Shift');
    } else {
      dashButton.remove();
    }
    const meter = panel.querySelector('.meter');
    meter.setAttribute('aria-label', name + ' · ' + (isHost ? 'Akku' : 'Leben'));
    const meterText = panel.querySelector('.meter-text');
    if (isHost) {
      meter.setAttribute('aria-valuenow', '100');
      meterText.id = 'hunter-charge-' + id;
      action.setAttribute('aria-describedby', meterText.id);
    } else {
      meterText.textContent = '–';
      panel.querySelector('.meter-name').hidden = false;
    }

    const player = {
      panel, meter, meterText, action, buttonCharge, cornerWarning, dash, dashValue, vector: { x: 0, y: 0 }, pressed: false, keyboardAction: false,
      layout: isHost ? hunterKeys[id] : ghostKeys, alternate: isHost ? null : ghostAlt,
    };
    let stickPointer = null;
    let actionPointer = null;
    let stickBounds;

    function updateStick(event) {
      const bounds = stickBounds;
      const range = Math.min(bounds.width, bounds.height) * 0.39;
      const x = (event.clientX - bounds.left - bounds.width / 2) / range;
      const y = (event.clientY - bounds.top - bounds.height / 2) / range;
      const length = Math.max(1, Math.hypot(x, y));
      player.vector = { x: x / length, y: y / length };
      knob.style.transform = 'translate(' + (player.vector.x * range * 0.72) + 'px,' + (player.vector.y * range * 0.72) + 'px)';
      publish();
    }

    function capture(element, event) {
      try {
        element.setPointerCapture(event.pointerId);
        return element.hasPointerCapture(event.pointerId);
      } catch {
        // The window listeners also follow touches outside the control.
        return false;
      }
    }

    function startsGesture(current, event) {
      return !current || current.id === event.pointerId ||
        (current.type === 'touch' && event.pointerType === 'touch' && event.isPrimary);
    }

    stick.addEventListener('pointerdown', event => {
      if (!startsGesture(stickPointer, event) || (event.pointerType !== 'touch' && event.button !== 0)) return;
      event.preventDefault();
      stickPointer = { id: event.pointerId, type: event.pointerType, captured: capture(stick, event) };
      stickBounds = stick.getBoundingClientRect();
      updateStick(event);
    });
    window.addEventListener('pointermove', event => {
      if (event.pointerType !== 'touch' && event.buttons === 0) release(event.pointerId);
      if (event.pointerId === stickPointer?.id) {
        if (stickPointer.captured && !stick.hasPointerCapture(event.pointerId)) release(event.pointerId);
        else updateStick(event);
      }
      if (event.pointerId === actionPointer?.id && actionPointer.captured && !action.hasPointerCapture(event.pointerId)) {
        release(event.pointerId);
      }
    }, listener);
    function release(id) {
      if (id === stickPointer?.id) {
        stickPointer = null;
        player.vector = { x: 0, y: 0 };
        knob.style.transform = '';
        publish();
      } else if (id === actionPointer?.id) {
        actionPointer = null;
        player.pressed = false;
        publish();
      }
    }
    const releasePointer = event => release(event.pointerId);
    for (const type of ['pointerup', 'pointercancel']) {
      window.addEventListener(type, releasePointer, listener);
    }
    stick.addEventListener('lostpointercapture', releasePointer);
    action.addEventListener('lostpointercapture', releasePointer);
    for (const type of ['touchend', 'touchcancel']) {
      window.addEventListener(type, event => {
        const touches = Array.from(event.touches);
        if (stickPointer?.type === 'touch' && !touches.some(touch => stick.contains(touch.target))) release(stickPointer.id);
        if (actionPointer?.type === 'touch' && !touches.some(touch => action.contains(touch.target))) release(actionPointer.id);
      }, { ...listener, passive: true });
    }
    action.addEventListener('pointerdown', event => {
      if (action.disabled || !startsGesture(actionPointer, event) || (event.pointerType !== 'touch' && event.button !== 0)) return;
      event.preventDefault();
      actionPointer = { id: event.pointerId, type: event.pointerType, captured: capture(action, event) };
      player.pressed = true;
      publish();
    });
    for (const type of ['keydown', 'keyup']) {
      action.addEventListener(type, event => {
        if (!['Space', 'Enter'].includes(event.code)) return;
        event.preventDefault();
        event.stopPropagation();
        player.keyboardAction = type === 'keydown';
        publish();
      });
    }

    if (dash) {
      player.requestDash = () => {
        if (dash.getAttribute('aria-disabled') !== 'true') onDash();
      };
      dash.addEventListener('pointerdown', event => {
        if (event.pointerType !== 'touch' && event.button !== 0) return;
        event.preventDefault();
        player.requestDash();
      });
      dash.addEventListener('click', event => {
        if (event.detail === 0) player.requestDash();
      });
    }

    player.clearAction = () => {
      const actionId = actionPointer?.id;
      actionPointer = null;
      if (actionId !== undefined && action.hasPointerCapture(actionId)) action.releasePointerCapture(actionId);
      player.pressed = false;
      player.keyboardAction = false;
    };

    player.clear = () => {
      const stickId = stickPointer?.id;
      stickPointer = null;
      if (stickId !== undefined && stick.hasPointerCapture(stickId)) stick.releasePointerCapture(stickId);
      player.clearAction();
      player.vector = { x: 0, y: 0 };
      knob.style.transform = '';
    };

    player.label = panel.querySelector('.player-alert');
    container.append(panel);
    return player;
  });

  function onKey(event) {
    if (event.type === 'keydown' && (event.target.closest('input, button, a') || event.metaKey || event.ctrlKey || event.altKey)) return;
    if (dashEnabled && event.type === 'keydown' && event.code === 'ShiftLeft') {
      event.preventDefault();
      if (!event.repeat) players[0].requestDash();
      return;
    }
    if (!players.some(player => player.layout.includes(event.code) || player.alternate?.includes(event.code))) return;
    event.preventDefault();
    if (event.type === 'keydown') keys.add(event.code);
    else keys.delete(event.code);
    publish();
  }

  function reset() {
    keys.clear();
    players.forEach(player => player.clear());
    publish();
  }

  window.addEventListener('keydown', onKey, listener);
  window.addEventListener('keyup', onKey, listener);
  window.addEventListener('blur', reset, listener);
  window.addEventListener('pagehide', reset, listener);
  matchMedia('(orientation: landscape)').addEventListener('change', reset, listener);
  publish();

  return {
    reset,
    update(state) {
      players.forEach((player, id) => {
        const actor = isHost ? state.hunters[id] : state.ghosts.find(ghost => ghost.id === index);
        const down = !actor || Boolean(actor.down);
        const max = isHost ? 100 : actor?.maxHealth ?? 100;
        const value = Math.ceil(isHost ? actor?.charge ?? 0 : actor?.health ?? 0);
        const level = actor?.warning ?? 0;
        const label = isHost
          ? (actor?.down ? 'Am Boden' : level === 2 ? 'Alarm' : level === 1 ? 'Geist nah' : '')
          : (down ? 'Ausgeschieden' : actor.lit ? 'Im Licht' : actor.revealed || state.flash > 0 ? 'Sichtbar' :
            actor.dashing ? 'Sprint' : actor.canGrab ? 'In Griffweite' : actor.cooldown > 0 ? 'Griff lädt' : '');
        player.panel.classList.toggle('warning', isHost && level > 0);
        player.panel.classList.toggle('near', isHost && level === 2);
        player.cornerWarning.hidden = !isHost || level === 0;
        const warningText = level === 2 ? 'GEIST SEHR NAH' : 'GEIST NAH';
        if (player.cornerWarning.textContent !== warningText) player.cornerWarning.textContent = warningText;
        player.action.classList.toggle('ready', Boolean(!isHost && actor?.canGrab));
        const becameDown = down && !player.panel.classList.contains('down');
        player.panel.classList.toggle('down', down);
        if (!isHost) {
          const blocked = down || actor.lit || actor.revealed;
          if (player.action.disabled !== blocked) {
            player.action.disabled = blocked;
            if (blocked) {
              player.clearAction();
              publish();
            }
          }
          if (becameDown) reset();
        }
        if (player.label.textContent !== label) player.label.textContent = label;
        if (player.dash) {
          const wait = actor?.dashCooldown ?? 0;
          const ready = !down && wait === 0;
          const text = wait > 0 ? (Math.ceil(wait * 10) / 10).toFixed(1).replace('.', ',') + ' s' : 'Dash';
          if (player.dashValue.textContent !== text) player.dashValue.textContent = text;
          if (player.dash.getAttribute('aria-disabled') !== String(!ready)) player.dash.setAttribute('aria-disabled', String(!ready));
          player.dash.classList.toggle('active', Boolean(actor?.dashing));
        }
        const meterLabel = isHost ? value + '%' : value + ' / ' + max;
        if (player.meterText.textContent !== meterLabel) {
          player.meterText.textContent = meterLabel;
          if (isHost) player.buttonCharge.textContent = meterLabel;
          player.meter.setAttribute('aria-valuemax', max);
          player.meter.setAttribute('aria-valuenow', value);
          player.meter.firstElementChild.style.width = (value / max * 100) + '%';
        }
      });
    },
    destroy() {
      reset();
      pointerEvents.abort();
      container.replaceChildren();
    },
  };
}
