import { assets } from './assets/config.js';

const cadence = { 1: 1150, 2: 520 };
const peakLevels = { 1: .21, 2: .4 };

function peakOf(buffer) {
  let peak = 0;
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    for (const sample of buffer.getChannelData(channel)) peak = Math.max(peak, Math.abs(sample));
  }
  return Math.max(.02, peak);
}

export function localWarningLevels(hunters, speakers) {
  return hunters.map((hunter, index) => speakers?.[index] ? 0 : hunter.warning);
}

export function createWarningAudio({ players = [0, 1, 2, 3], stereo = false } = {}) {
  const channels = players.map(player => ({ player, level: 0, playing: 0, timer: null, voices: new Set() }));
  let context;
  let load;
  let samples;
  let enabled = false;
  let generation = 0;

  async function loadSample(player) {
    const response = await fetch(assets.warningSounds[player]);
    if (!response.ok) throw new Error('Warnton konnte nicht geladen werden.');
    const buffer = await context.decodeAudioData(await response.arrayBuffer());
    return { buffer, peak: peakOf(buffer) };
  }

  function play(channel, level) {
    if (!enabled || context.state !== 'running') return;
    const { buffer, peak } = samples.get(channel.player);
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    gain.gain.value = peakLevels[level] / peak;
    source.connect(gain);
    const pan = stereo && context.createStereoPanner ? context.createStereoPanner() : null;
    if (pan) {
      pan.pan.value = channel.player % 2 === 0 ? -.7 : .7;
      gain.connect(pan);
      pan.connect(context.destination);
    } else {
      gain.connect(context.destination);
    }
    source.onended = () => {
      channel.voices.delete(source);
      source.disconnect();
      gain.disconnect();
      pan?.disconnect();
    };
    channel.voices.add(source);
    source.start();
  }

  function reconcile(channel) {
    const level = enabled ? channel.level : 0;
    if (level === channel.playing) return;
    clearInterval(channel.timer);
    for (const source of channel.voices) source.stop();
    channel.playing = level;
    if (level) {
      play(channel, level);
      channel.timer = setInterval(() => play(channel, level), cadence[level]);
    }
  }

  function disable() {
    generation++;
    enabled = false;
    for (const channel of channels) {
      clearInterval(channel.timer);
      channel.playing = 0;
      for (const source of channel.voices) source.stop();
    }
  }

  return {
    async enable() {
      const current = ++generation;
      const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
      context ??= new Context();
      await context.resume();
      load ??= Promise.all(players.map(async player => [player, await loadSample(player)]))
        .then(entries => new Map(entries))
        .catch(error => {
          load = undefined;
          throw error;
        });
      samples = await load;
      if (current !== generation) return false;
      enabled = true;
      channels.forEach(reconcile);
      return true;
    },
    disable,
    close() {
      disable();
      return context?.close();
    },
    update(levels) {
      for (const channel of channels) {
        const level = levels[channel.player];
        channel.level = level === 1 || level === 2 ? level : 0;
        reconcile(channel);
      }
    },
    test(player) {
      const channel = channels.find(entry => entry.player === player);
      if (channel && !channel.playing) play(channel, 2);
    },
  };
}
