import { assets } from './assets/config.js';

const cadence = { 1: 1150, 2: 520 };
const volumes = { 1: .62, 2: 1 };

export function localWarningLevels(hunters, speakers) {
  return hunters.map((hunter, index) => speakers?.[index] ? 0 : hunter.warning);
}

export function createWarningAudio({ players = [0, 1, 2, 3], onBlocked } = {}) {
  const channels = players.map(player => ({ player, level: 0, playing: 0, timer: null, media: null, unlocked: false }));
  let enabled = false;
  let generation = 0;

  function play(channel, level) {
    channel.media.volume = volumes[level];
    channel.media.currentTime = 0;
    return channel.media.play();
  }

  function stop(channel) {
    clearInterval(channel.timer);
    channel.media?.pause();
    channel.playing = 0;
  }

  function disable() {
    generation++;
    enabled = false;
    channels.forEach(stop);
  }

  function warn(channel, level) {
    const current = generation;
    play(channel, level).catch(error => {
      if (current !== generation || error.name === 'AbortError') return;
      channel.unlocked = false;
      disable();
      onBlocked?.();
    });
  }

  function reconcile(channel) {
    const level = enabled ? channel.level : 0;
    if (level === channel.playing) return;
    stop(channel);
    if (!level) return;
    channel.playing = level;
    warn(channel, level);
    channel.timer = setInterval(() => warn(channel, level), cadence[level]);
  }

  return {
    async enable(testPlayer) {
      const current = ++generation;
      // Use the system media route on iPad, including in the home-screen web app.
      try {
        if (navigator.audioSession) navigator.audioSession.type = 'playback';
      } catch {
        // HTML media still uses the default system route.
      }

      // Each media element needs its own user-initiated playback on WebKit.
      const activation = channels.map(async channel => {
        if (!channel.media) {
          channel.media = new Audio(assets.warningSounds[channel.player]);
          channel.media.preload = 'auto';
        }
        const test = channel.player === testPlayer;
        if (channel.unlocked && !test) return;
        await play(channel, 2);
        if (current !== generation) return;
        channel.unlocked = true;
        // The recordings start with a short silent lead-in for this unlock.
        if (!test && !channel.playing) channel.media.pause();
      });
      let startupTimeout;
      try {
        await Promise.race([
          Promise.all(activation),
          new Promise((_, reject) => {
            startupTimeout = setTimeout(() => reject(new Error('Audio start timed out')), 4500);
          }),
        ]);
      } finally {
        clearTimeout(startupTimeout);
      }
      if (current !== generation) return false;
      enabled = true;
      channels.forEach(reconcile);
      return true;
    },
    disable,
    close() {
      disable();
      for (const channel of channels) {
        channel.media?.removeAttribute('src');
        channel.media?.load();
      }
    },
    update(levels) {
      for (const channel of channels) {
        const level = levels[channel.player];
        channel.level = level === 1 || level === 2 ? level : 0;
        reconcile(channel);
      }
    },
  };
}
