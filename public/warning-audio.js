import { assets } from './assets/config.js';

const cadence = { 1: 1150, 2: 520 };
const volumes = { 1: .62, 2: 1 };

export function audioErrorMessage(error) {
  const reason = {
    NotAllowedError: 'Der Browser hat die Wiedergabe blockiert.',
    NotSupportedError: 'Die Tondatei ließ sich nicht laden oder abspielen.',
    AbortError: 'Die Wiedergabe wurde unterbrochen.',
    TimeoutError: 'Die Tondatei hat zu lange zum Starten gebraucht.',
  };
  const code = error?.name ?? 'Audiofehler';
  return (reason[code] ?? 'Der Ton konnte nicht gestartet werden.') + ' (' + code + ')';
}

function usePlaybackSession() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
  } catch {
    // HTML media still uses the default system route.
  }
}

async function play(media, level) {
  media.volume = volumes[level];
  if (media.currentTime > 0) media.currentTime = 0;
  return media.play();
}

async function startMedia(media) {
  let timeout;
  try {
    await Promise.race([
      play(media, 2),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new DOMException('Audio start timed out', 'TimeoutError')), 5000);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

export function localWarningLevels(hunters, speakers) {
  return hunters.map((hunter, index) => speakers?.[index] ? 0 : hunter.warning);
}

export function createWarningAudio({ players = [0, 1, 2, 3], onBlocked } = {}) {
  const channels = players.map(player => ({ player, level: 0, playing: 0, timer: null, media: null, unlocked: false }));
  let enabled = false;
  let generation = 0;
  let preview;
  let previewPlayer;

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
    play(channel.media, level).catch(error => {
      if (current !== generation || error.name === 'AbortError') return;
      channel.unlocked = false;
      stop(channel);
      const partial = channels.some(other => other.unlocked);
      if (!partial) disable();
      onBlocked?.(error, partial);
    });
  }

  function reconcile(channel) {
    const level = enabled && channel.unlocked ? channel.level : 0;
    if (level === channel.playing) return;
    stop(channel);
    if (!level) return;
    channel.playing = level;
    warn(channel, level);
    channel.timer = setInterval(() => warn(channel, level), cadence[level]);
  }

  return {
    async enable() {
      const current = ++generation;
      usePlaybackSession();

      // Each media element needs its own user-initiated playback on WebKit.
      const results = await Promise.allSettled(channels.map(async channel => {
        if (!channel.media) {
          channel.media = new Audio(assets.warningSounds[channel.player]);
          channel.media.preload = 'auto';
        }
        if (channel.unlocked) return;
        try {
          await startMedia(channel.media);
        } catch (error) {
          if (current === generation) channel.media.pause();
          throw error;
        }
        if (current !== generation) return;
        channel.unlocked = true;
        // The recordings start with a short silent lead-in for this unlock.
        channel.media.pause();
      }));
      if (current !== generation) return false;
      const failure = results.find(result => result.status === 'rejected');
      if (failure && !channels.some(channel => channel.unlocked)) throw failure.reason;
      enabled = true;
      channels.forEach(reconcile);
      if (failure) onBlocked?.(failure.reason, true);
      return true;
    },
    async test(player) {
      usePlaybackSession();
      if (!preview) preview = new Audio();
      if (previewPlayer !== player) {
        preview.src = assets.warningSounds[player];
        previewPlayer = player;
      }
      try {
        await startMedia(preview);
      } catch (error) {
        preview.pause();
        throw error;
      }
    },
    disable,
    close() {
      disable();
      for (const media of [...channels.map(channel => channel.media), preview]) {
        if (!media) continue;
        media.pause();
        media.removeAttribute('src');
        media.load();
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
