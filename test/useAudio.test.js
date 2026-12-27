import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRoot } from 'react-dom/client';
import { createElement, act } from 'react';
import { useAudio } from '../src/useAudio.js';
import { INSTRUMENTS } from '../src/tuning.js';

// Node runs this file in isolation. The component renders no elements.
// Supply only a root event target and fake Web Audio / MediaDevices APIs.
test('the React audio hook releases capture, recovers errors and retains a stream across preset changes', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const events = [];
  let active,
    requests = 0,
    tracks = 0,
    contexts = 0,
    plucks = 0,
    setting = 'grant',
    output;
  const api = { addEventListener() {}, removeEventListener() {} };
  global.window = {
    ...api,
    HTMLIFrameElement: class {},
    AudioContext: class {
      constructor() {
        contexts++;
        this.sampleRate = 48000;
        this.currentTime = 0;
      }
      async resume() {}
      async close() {
        contexts--;
      }
      createMediaStreamSource() {
        return node();
      }
      createAnalyser() {
        return {
          ...node(),
          getFloatTimeDomainData(samples) {
            for (let i = 0; i < samples.length; i++) samples[i] = Math.sin((2 * Math.PI * 110 * i) / 48000);
          },
        };
      }
      createScriptProcessor(size) {
        return (output = { ...node(), size });
      }
      createOscillator() {
        return {
          ...node(),
          frequency: {
            setValueAtTime() {
              plucks++;
            },
          },
          setPeriodicWave() {},
          start() {},
          stop() {},
        };
      }
      createPeriodicWave() {}
      createGain() {
        return {
          ...node(),
          gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
        };
      }
    },
  };
  function node() {
    return { connect() {}, disconnect() {} };
  }
  global.document = window.document = { ...api, nodeType: 9 };
  const inputs = ['primary', 'second'].map((deviceId) => ({ deviceId, label: deviceId, kind: 'audioinput' }));
  const capture = {
    async getUserMedia({ audio }) {
      requests++;
      if (setting !== 'grant') throw new DOMException('', setting);
      tracks++;
      const deviceId = audio.deviceId?.exact || 'primary';
      const input = {
        stop() {
          tracks--;
        },
        getSettings() {
          return { deviceId };
        },
      };
      return { getAudioTracks: () => [input], getTracks: () => [input] };
    },
    async enumerateDevices() {
      return inputs;
    },
  };
  Object.defineProperty(global, 'navigator', { value: { mediaDevices: capture }, configurable: true });
  const root = createRoot({ ...api, ownerDocument: document, nodeType: 1, tagName: 'DIV' });
  const track = (name, opts) => events.push([name, opts]);
  function Host({ slug }) {
    const config = INSTRUMENTS[slug],
      strings = config.tunings[0].strings;
    active = useAudio({ config, range: config.range, strings, a4: 440, slug, track });
    return null;
  }
  async function render(slug) {
    await act(async () => root.render(createElement(Host, { slug })));
  }
  await render('guitar');
  for (const failure of ['NotAllowedError', 'NotFoundError']) {
    setting = failure;
    await act(async () => active.toggleListening());
    assert.ok(active.permissionError);
    assert.equal(active.listening, false);
    assert.equal(contexts, 0);
  }
  await act(async () => active.chooseString(INSTRUMENTS.guitar.tunings[0].strings[0]));
  assert.equal(plucks, 1);
  assert.equal(requests, 2);
  setting = 'grant';
  await act(async () => active.toggleListening());
  assert.equal(active.listening, true);
  assert.equal(requests, 3);
  assert.equal(tracks, 1);
  assert.equal(contexts, 1);
  await act(async () => output.onaudioprocess());
  assert.ok(Math.abs(active.pitch.frequency - 110) < 0.1);
  for (const slug of ['bass', 'ukulele', 'mandolin', 'guitar']) {
    await render(slug);
    assert.equal(output.size, INSTRUMENTS[slug].sampleSize);
    assert.equal(active.listening, true);
    assert.equal(requests, 3);
    assert.equal(tracks, 1);
  }
  await act(async () => active.chooseInput(inputs[1], 1));
  assert.equal(requests, 4);
  assert.equal(tracks, 1);
  assert.equal(active.selectedInput, 'second');
  await act(async () => root.unmount());
  assert.equal(contexts, 0);
  assert.equal(tracks, 0);
  assert.deepEqual(
    events.map(([name]) => name),
    ['reference_tone_played', 'tuner_started', 'tuner_started'],
  );
  assert.ok(events.every(([, params]) => Object.keys(params).join() === 'tuning'));
});
