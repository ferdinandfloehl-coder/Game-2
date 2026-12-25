import { assets } from './assets/config.js';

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

async function play(media) {
  if (media.currentTime > 0) media.currentTime = 0;
  return media.play();
}

async function startMedia(media) {
  let timeout;
  try {
    await Promise.race([
      play(media),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new DOMException('Audio start timed out', 'TimeoutError')), 5000);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

export function localWarningIntervals(hunters, speakers) {
  return hunters.map((hunter, index) => speakers?.[index] ? 0 : hunter.warningInterval);
}

export function createWarningAudio({ players = [0, 1, 2, 3], onBlocked } = {}) {
  const channels = players.map(player => ({
    player, interval: 0, lastBeep: null, timer: null, media: null, unlocked: false,
  }));
  let enabled = false;
  let generation = 0;
  let preview;
  let previewPlayer;

  function stop(channel) {
    clearTimeout(channel.timer);
    channel.media?.pause();
    channel.lastBeep = null;
  }

  function disable() {
    generation++;
    enabled = false;
    channels.forEach(stop);
  }

  function warn(channel) {
    const current = generation;
    play(channel.media).catch(error => {
      if (current !== generation || error.name === 'AbortError') return;
      channel.unlocked = false;
      stop(channel);
      const partial = channels.some(other => other.unlocked);
      if (!partial) disable();
      onBlocked?.(error, partial);
    });
  }

  function schedule(channel) {
    clearTimeout(channel.timer);
    if (!enabled || !channel.unlocked || !channel.interval) return;
    const now = performance.now();
    let remaining = channel.lastBeep === null ? 0 : channel.lastBeep + channel.interval - now;
    if (remaining <= 1) {
      channel.lastBeep = now;
      warn(channel);
      remaining = channel.interval;
    }
    channel.timer = setTimeout(() => schedule(channel), remaining);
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
      channels.forEach(schedule);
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
    update(intervals) {
      for (const channel of channels) {
        const value = intervals[channel.player];
        const interval = Number.isFinite(value) && value >= 350 ? value : 0;
        if (interval === channel.interval) continue;
        channel.interval = interval;
        if (interval) schedule(channel);
        else stop(channel);
      }
    },
  };
}
