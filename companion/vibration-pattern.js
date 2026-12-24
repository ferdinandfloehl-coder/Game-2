const patterns = {
  system: { gap: 610, pulseLength: 400, warningRepeat: 1550, alarmRepeat: 1440 },
  impact: { gap: 145, pulseLength: 120, warningRepeat: 1150, alarmRepeat: 540 },
};

export function warningPattern(mode, level) {
  const pattern = patterns[mode];
  const secondAt = level === 2 ? pattern.gap : null;
  return {
    secondAt,
    repeatAfter: level === 2 ? pattern.alarmRepeat : pattern.warningRepeat,
    finishAfter: (secondAt ?? 0) + pattern.pulseLength,
  };
}

export function playWarningPattern(pattern, play, done) {
  let second;
  function beat() {
    play();
    if (pattern.secondAt !== null) second = setTimeout(play, pattern.secondAt);
  }

  beat();
  const timer = done ? setTimeout(done, pattern.finishAfter) : setInterval(beat, pattern.repeatAfter);
  return () => {
    clearTimeout(second);
    if (done) clearTimeout(timer);
    else clearInterval(timer);
  };
}
