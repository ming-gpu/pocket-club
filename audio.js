'use strict';

const GameAudio = (() => {
  const FILES = {
    collision: 'sounds/mac-quack.mp3',
    pocket: 'sounds/duck-toy-sound.mp3',
    end: 'sounds/puppy-bark.mp3',
  };
  // Collision sounds are throttled to avoid machine-gun playback on breaks.
  const THROTTLE_MS = { collision: 90, pocket: 0, end: 0 };

  function eventSound(type, ctx = {}) {
    if (ctx.muted) return null;
    if (type === 'hit') {
      if ((ctx.speed || 0) <= 55) return null;
      const last = ctx.lastCollisionAt ?? 0;
      const now = ctx.now ?? 0;
      if (THROTTLE_MS.collision && now - last < THROTTLE_MS.collision) return null;
      // Collision happens before the game changes turns; don't gate it by whose turn it is.
      return 'collision';
    }
    if (type === 'pot') return 'pocket';
    if (type === 'rail') return 'collision';
    if (type === 'end') {
      if (ctx.ended) return null;
      return 'end';
    }
    return null;
  }

  // Reuse the exact Audio elements primed during a user gesture. Safari/iOS
  // does not reliably transfer that activation to cloneNode() media elements.
  function createPlayer(AudioCtor) {
    const clips = {};
    let lastCollisionAt = -Infinity,
      mutedState = false;
    const pendingUnlocks = new Set();
    const queuedPlayback = new WeakMap();

    function clip(name) {
      if (!FILES[name] || !AudioCtor) return null;
      if (!clips[name]) {
        clips[name] = new AudioCtor(FILES[name]);
        clips[name].preload = 'auto';
      }
      return clips[name];
    }

    function unlock() {
      for (const name of Object.keys(FILES)) {
        const a = clip(name);
        if (!a || a._primed) continue;
        a._primed = true;
        try {
          a.muted = true;
          const pending = a.play();
          if (pending && typeof pending.then === 'function') {
            const unlockPending = pending.then(() => {
              pendingUnlocks.delete(a);
              a._unlockPending = null;
              a._primed = true;
              const queued = queuedPlayback.get(a);
              queuedPlayback.delete(a);
              if (!mutedState && queued) {
                queued();
              } else {
                a.pause();
                try { a.currentTime = 0; } catch {}
                a.muted = mutedState;
              }
            }).catch(() => {
              // A later tap may retry unlock if Safari rejected the first play.
              a._primed = false;
              a._unlockPending = null;
              queuedPlayback.delete(a);
              pendingUnlocks.delete(a);
            });
            pendingUnlocks.add(a);
            a._unlockPending = unlockPending;
          } else {
            a.pause();
            try { a.currentTime = 0; } catch {}
          }
          // Changing muted immediately can cancel Safari's activation attempt.
          // Playback will unmute this same element when the unlock promise settles.
          if (!pending || typeof pending.then !== 'function') a.muted = mutedState;
          else if (pendingUnlocks.has(a)) {
            a._unlockPending.then(() => { a.muted = mutedState; });
          }
        } catch {
          a._primed = false;
          a.muted = false;
        }
      }
    }

    function setMuted(value) {
      mutedState = !!value;
      for (const a of Object.values(clips)) {
        a.muted = mutedState;
      }
    }

    function play(name, muted, now = 0) {
      setMuted(muted);
      if (mutedState) return false;
      if (name === 'collision') {
        if (now - lastCollisionAt < THROTTLE_MS.collision) return false;
        lastCollisionAt = now;
      }
      const a = clip(name);
      if (!a) return false;
      try {
        const startPlayback = () => {
          a.muted = false;
          a.currentTime = 0;
          const pending = a.play();
          if (pending && typeof pending.catch === 'function') pending.catch(() => {});
        };
        if (pendingUnlocks.has(a)) {
          queuedPlayback.set(a, startPlayback);
        } else {
          startPlayback();
        }
        return true;
      } catch {
        return false;
      }
    }

    return { clip, unlock, play, setMuted };
  }

  return { FILES, THROTTLE_MS, eventSound, createPlayer };
})();

if (typeof module !== 'undefined') module.exports = GameAudio;
