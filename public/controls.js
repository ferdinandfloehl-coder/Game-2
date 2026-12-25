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
    return players.map(({ vector, pressed, layout, alternate, keyboardAction }) => {
      const [up, left, down, right, action] = layout;
      const isPressed = key => keys.has(key) || Boolean(alternate && keys.has(alternate[layout.indexOf(key)]));
      const x = Number(isPressed(right)) - Number(isPressed(left));
      const y = Number(isPressed(down)) - Number(isPressed(up));
      const length = Math.max(1, Math.hypot(x, y));
      return {
        x: vector.x || vector.y ? vector.x : x / length,
        y: vector.x || vector.y ? vector.y : y / length,
        action: pressed || keyboardAction || isPressed(action),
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
    meter.setAttribute('aria-valuenow', '100');
    meter.setAttribute('aria-label', name + ' · ' + (isHost ? 'Akku' : 'Energie'));
    const percent = panel.querySelector('.meter-text');
    if (isHost) {
      percent.id = 'hunter-charge-' + id;
      action.setAttribute('aria-describedby', percent.id);
    }

    const player = {
      panel, meter, percent, action, buttonCharge, cornerWarning, dash, dashValue, vector: { x: 0, y: 0 }, pressed: false, keyboardAction: false,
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
      } catch {
        // The window listeners also follow touches outside the control.
      }
    }

    stick.addEventListener('pointerdown', event => {
      if (stickPointer !== null || (event.pointerType !== 'touch' && event.button !== 0)) return;
      event.preventDefault();
      stickPointer = event.pointerId;
      stickBounds = stick.getBoundingClientRect();
      capture(stick, event);
      updateStick(event);
    });
    window.addEventListener('pointermove', event => {
      if (event.pointerId === stickPointer) updateStick(event);
    }, listener);
    function release(event) {
      if (event.pointerId === stickPointer) {
        stickPointer = null;
        player.vector = { x: 0, y: 0 };
        knob.style.transform = '';
        publish();
      } else if (event.pointerId === actionPointer) {
        actionPointer = null;
        player.pressed = false;
        publish();
      }
    }
    for (const type of ['pointerup', 'pointercancel']) {
      window.addEventListener(type, release, listener);
    }
    action.addEventListener('pointerdown', event => {
      if (actionPointer !== null || (event.pointerType !== 'touch' && event.button !== 0)) return;
      event.preventDefault();
      actionPointer = event.pointerId;
      capture(action, event);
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

    player.clear = () => {
      if (stickPointer !== null && stick.hasPointerCapture(stickPointer)) stick.releasePointerCapture(stickPointer);
      if (actionPointer !== null && action.hasPointerCapture(actionPointer)) action.releasePointerCapture(actionPointer);
      stickPointer = null;
      actionPointer = null;
      player.vector = { x: 0, y: 0 };
      player.pressed = false;
      player.keyboardAction = false;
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

  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  window.addEventListener('blur', reset);
  publish();

  return {
    reset,
    update(state) {
      players.forEach((player, id) => {
        const actor = isHost ? state.hunters[id] : state.ghosts.find(ghost => ghost.id === index);
        const down = !actor || Boolean(actor.down);
        const value = Math.ceil(isHost ? actor?.charge ?? 0 : (actor?.health ?? 0) / (state.ghostCount === 2 ? 0.75 : 1));
        const level = actor?.warning ?? 0;
        const label = isHost
          ? (actor?.down ? 'Am Boden' : level === 2 ? 'Alarm' : level === 1 ? 'Geist nah' : '')
          : (down ? 'Ausgeschieden' : actor.revealed || state.flash > 0 ? 'Sichtbar' :
            actor.dashing ? 'Sprint' : actor.canGrab ? 'In Griffweite' : actor.cooldown > 0 ? 'Griff lädt' : '');
        player.panel.classList.toggle('warning', isHost && level > 0);
        player.panel.classList.toggle('near', isHost && level === 2);
        player.cornerWarning.hidden = !isHost || level === 0;
        const warningText = level === 2 ? 'GEIST SEHR NAH' : 'GEIST NAH';
        if (player.cornerWarning.textContent !== warningText) player.cornerWarning.textContent = warningText;
        player.action.classList.toggle('ready', Boolean(!isHost && actor?.canGrab));
        player.panel.classList.toggle('down', down);
        if (!isHost && player.action.disabled !== down) {
          player.action.disabled = down;
          if (down) reset();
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
        if (player.percent.textContent !== value + '%') {
          player.percent.textContent = value + '%';
          if (isHost) player.buttonCharge.textContent = value + '%';
          player.meter.setAttribute('aria-valuenow', value);
          player.meter.firstElementChild.style.width = value + '%';
        }
      });
    },
    destroy() {
      reset();
      pointerEvents.abort();
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', reset);
      container.replaceChildren();
    },
  };
}
