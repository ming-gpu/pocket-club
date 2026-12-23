const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const Pool = require('../physics.js');

const audioSource = readFileSync(join(__dirname, '../audio.js'), 'utf8');
const gameSource = readFileSync(join(__dirname, '../game.js'), 'utf8');
const drain = () => new Promise(setImmediate);

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    },
    removeItem(key) {
      data.delete(key);
    },
    snapshot() {
      return Object.fromEntries(data);
    },
  };
}

function soundRig({ storage: initialStorage = {}, session = 'missing' } = {}) {
  const events = [];
  const contexts = [];
  const gains = [];
  const started = [];
  const oscillatorsStarted = [];
  const createdTags = [];
  const storage = memoryStorage(initialStorage);
  let sessionType = 'auto';

  const navigator = {};
  if (session === 'supported') {
    navigator.audioSession = {
      get type() {
        return sessionType;
      },
      set type(value) {
        events.push('audioSession:' + value);
        sessionType = value;
      },
    };
  } else if (session === 'throwing') {
    navigator.audioSession = {
      get type() {
        return sessionType;
      },
      set type(value) {
        events.push('audioSession:throw');
        throw new Error(`audio session rejected ${value}`);
      },
    };
  }

  class MockAudioContext {
    constructor() {
      this.state = 'suspended';
      this.currentTime = 0;
      this.destination = {};
      contexts.push(this);
    }
    resume() {
      events.push('resume');
      return Promise.resolve().then(() => {
        this.state = 'running';
      });
    }
    decodeAudioData(bytes) {
      return Promise.resolve({ bytes });
    }
    createGain() {
      const node = {
        gain: {
          value: 1,
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {},
        disconnect() {},
      };
      gains.push(node);
      return node;
    }
    createBufferSource() {
      const voice = {
        buffer: null,
        onended: null,
        connect() {},
        disconnect() {},
        start() {
          started.push(voice);
        },
        stop() {
          assert.fail('an overlapping effect must not stop another source');
        },
      };
      return voice;
    }
    createOscillator() {
      return {
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        start() {
          oscillatorsStarted.push(this);
        },
        stop() {},
      };
    }
  }

  const elements = new Map();
  function makeElement(key) {
    const childElements = new Map();
    return Object.assign(new EventTarget(), {
      classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
      style: { setProperty() {} },
      attributes: {},
      textContent: '',
      innerHTML: '',
      title: '',
      disabled: false,
      open: false,
      childrenList: [],
      clientHeight: 200,
      setAttribute(name, value) {
        this.attributes[name] = String(value);
      },
      getAttribute(name) {
        return this.attributes[name] ?? null;
      },
      querySelector(selector) {
        const childKey = key + ' ' + selector;
        if (!childElements.has(childKey)) childElements.set(childKey, makeElement(childKey));
        return childElements.get(childKey);
      },
      append(...nodes) {
        this.childrenList.push(...nodes);
      },
      replaceChildren(...nodes) {
        this.childrenList = [...nodes];
      },
      showModal() {
        this.open = true;
      },
      close() {
        this.open = false;
        this.onclose?.();
      },
      setPointerCapture() {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 600 }),
    });
  }
  function getElement(key) {
    if (!elements.has(key)) elements.set(key, makeElement(key));
    return elements.get(key);
  }

  const document = Object.assign(new EventTarget(), {
    querySelector: getElement,
    querySelectorAll: () => [],
    createElement(tag) {
      createdTags.push(tag);
      const node = makeElement('created:' + tag + ':' + createdTags.length);
      node.tagName = tag.toUpperCase();
      return node;
    },
    body: getElement('body'),
    fonts: { ready: Promise.resolve() },
    hidden: false,
  });

  const window = Object.assign(new EventTarget(), {
    innerHeight: 600,
    AudioContext: MockAudioContext,
  });

  let time = 0;
  const frames = [];
  let frameSeq = 0;
  const requestAnimationFrame = (fn) => {
    frames.push(fn);
    return ++frameSeq;
  };

  const context = vm.createContext({
    Pool: { ...Pool, rack: () => Pool.rack(() => 0.1) },
    Paint: { resize() {}, frame() {} },
    document,
    window,
    navigator,
    localStorage: storage,
    requestAnimationFrame,
    matchMedia: () => ({ matches: false }),
    ResizeObserver: class {
      observe() {}
    },
    performance: { now: () => time },
    fetch: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }),
    console: { warn() {}, log() {}, error() {} },
    setTimeout,
    clearTimeout,
  });
  vm.runInContext(audioSource, context, { filename: 'audio.js' });
  vm.runInContext(gameSource, context, { filename: 'game.js' });

  function advance(count = 10) {
    for (let i = 0; i < count; i++) {
      time += 16;
      const frame = frames.shift();
      if (frame) frame(time);
    }
  }
  function pointer(type, clientY, clientX = 25, target = '#slider') {
    getElement(target).dispatchEvent(
      Object.assign(new Event('pointer' + type, { cancelable: true }), {
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
        clientX,
        clientY,
      }),
    );
  }
  function click(selector) {
    const element = getElement(selector);
    if (typeof element.onclick === 'function') element.onclick();
    else element.dispatchEvent(new Event('click'));
  }
  function clickAction(label) {
    const button = getElement('#actions').childrenList.find((node) => node.textContent === label);
    assert.ok(button, `missing modal action: ${label}`);
    button.onclick();
  }
  function shoot() {
    pointer('down', 100);
    pointer('move', 185);
    pointer('up', 185);
    advance(60);
  }

  return {
    events,
    contexts,
    gains,
    started,
    oscillatorsStarted,
    createdTags,
    storage,
    navigator,
    window,
    sound: () => getElement('#sound'),
    soundUse: () => getElement('#sound use'),
    click,
    clickAction,
    pointer,
    advance,
    shoot,
  };
}

test('fresh open starts with sound off and no audio activation', () => {
  const r = soundRig();
  assert.equal(r.sound().title, 'Enable sounds');
  assert.equal(r.sound().attributes['aria-label'], 'Enable sounds');
  assert.equal(r.soundUse().attributes.href, '#mute');
  assert.equal(r.gains[0].gain.value, 0);
  assert.deepEqual(r.events, []);
  assert.equal(r.started.length, 0);
  assert.equal(r.oscillatorsStarted.length, 0);

  // Opening settings, starting a new game, and other gestures stay silent.
  r.click('#rules');
  r.clickAction('Done');
  r.click('#restart');
  r.clickAction('New game');
  r.window.dispatchEvent(new Event('click'));
  assert.equal(r.gains[0].gain.value, 0);
  assert.deepEqual(r.events, []);
  assert.equal(r.started.length, 0);
});

test('legacy saved mute preferences do not restore sound on', () => {
  for (const saved of ['0', '1']) {
    const r = soundRig({ session: 'supported', storage: { clubMute: saved } });
    assert.equal(r.sound().title, 'Enable sounds', `clubMute=${saved}`);
    assert.equal(r.sound().attributes['aria-label'], 'Enable sounds', `clubMute=${saved}`);
    assert.equal(r.soundUse().attributes.href, '#mute', `clubMute=${saved}`);
    assert.equal(r.gains[0].gain.value, 0, `clubMute=${saved}`);
    assert.deepEqual(r.events, [], `clubMute=${saved}`);
    assert.equal(r.started.length, 0, `clubMute=${saved}`);
  }
});

test('Sound On gesture sets playback session before resume and plays an effect', async () => {
  const r = soundRig({ session: 'supported', storage: { clubMute: '0' } });
  r.click('#sound');

  assert.equal(r.sound().title, 'Mute sounds');
  assert.equal(r.sound().attributes['aria-label'], 'Mute sounds');
  assert.equal(r.soundUse().attributes.href, '#volume');
  assert.equal(r.gains[0].gain.value, 1);
  assert.equal(r.navigator.audioSession.type, 'playback');
  assert.deepEqual(r.events.slice(0, 2), ['audioSession:playback', 'resume']);
  assert.ok(r.events.indexOf('audioSession:playback') < r.events.indexOf('resume'));

  await drain();
  await drain();
  assert.equal(r.started.length, 1, 'the click should play the collision effect');
  assert.ok(!r.createdTags.includes('audio'), 'no silent audio element fallback should be created');
});

test('Sound Off after opt-in silences output, restores session, and blocks gameplay effects', async () => {
  const r = soundRig({ session: 'supported' });
  r.click('#sound');
  await drain();
  await drain();
  assert.ok(r.started.length >= 1);
  const voicesAfterOn = r.started.length;

  r.click('#sound');
  assert.equal(r.sound().title, 'Enable sounds');
  assert.equal(r.sound().attributes['aria-label'], 'Enable sounds');
  assert.equal(r.soundUse().attributes.href, '#mute');
  assert.equal(r.gains[0].gain.value, 0);
  assert.equal(r.navigator.audioSession.type, 'auto');

  await drain();
  r.shoot();
  assert.equal(r.started.length, voicesAfterOn, 'muted gameplay must not start effects');
  assert.equal(r.oscillatorsStarted.length, 0, 'muted shots must not start tones');
  assert.equal(r.sound().title, 'Enable sounds');
  assert.equal(r.gains[0].gain.value, 0);
});

test('sound stays enabled through settings, gameplay, and New Game, then reloads off', async () => {
  const stored = { clubMute: '0' };
  const r = soundRig({ session: 'supported', storage: stored });
  r.click('#sound');
  await drain();
  await drain();
  assert.equal(r.sound().title, 'Mute sounds');
  assert.equal(r.gains[0].gain.value, 1);

  r.click('#rules');
  assert.equal(r.sound().title, 'Mute sounds');
  assert.equal(r.gains[0].gain.value, 1);
  r.clickAction('Done');
  assert.equal(r.sound().title, 'Mute sounds');

  const voicesBeforeShot = r.started.length;
  r.shoot();
  assert.equal(r.sound().title, 'Mute sounds');
  assert.equal(r.gains[0].gain.value, 1);
  assert.ok(r.started.length > voicesBeforeShot, 'unmuted gameplay should play effects');
  assert.ok(r.oscillatorsStarted.length > 0, 'unmuted shot should play its synthesized tone');

  r.click('#restart');
  assert.equal(r.sound().title, 'Mute sounds');
  r.clickAction('New game');
  assert.equal(r.sound().title, 'Mute sounds');
  assert.equal(r.sound().attributes['aria-label'], 'Mute sounds');
  assert.equal(r.soundUse().attributes.href, '#volume');
  assert.equal(r.gains[0].gain.value, 1);

  const reloaded = soundRig({ session: 'supported', storage: r.storage.snapshot() });
  assert.equal(reloaded.sound().title, 'Enable sounds');
  assert.equal(reloaded.sound().attributes['aria-label'], 'Enable sounds');
  assert.equal(reloaded.soundUse().attributes.href, '#mute');
  assert.equal(reloaded.gains[0].gain.value, 0);
  assert.deepEqual(reloaded.events, []);
  assert.equal(reloaded.started.length, 0);
});

test('missing navigator.audioSession keeps Web Audio playback working', async () => {
  const r = soundRig({ session: 'missing' });
  r.click('#sound');
  assert.equal(r.sound().title, 'Mute sounds');
  assert.equal(r.gains[0].gain.value, 1);
  assert.deepEqual(r.events, ['resume']);
  await drain();
  await drain();
  assert.equal(r.started.length, 1);
});

test('throwing navigator.audioSession still unlocks and plays safely', async () => {
  const r = soundRig({ session: 'throwing' });
  r.click('#sound');
  assert.equal(r.sound().title, 'Mute sounds');
  assert.equal(r.gains[0].gain.value, 1);
  assert.deepEqual(r.events.slice(0, 2), ['audioSession:throw', 'resume']);
  await drain();
  await drain();
  assert.equal(r.started.length, 1);
});
