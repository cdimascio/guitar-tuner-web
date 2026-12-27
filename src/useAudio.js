import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { connectDetector, createFilter, createProgress, pluck } from './audio.js';

const useMeterEffect = import.meta.env?.SSR ? useEffect : useLayoutEffect;

function createContext() {
  const Context = window.AudioContext || window.webkitAudioContext;
  return new Context();
}

function close(context) {
  if (context && context.state !== 'closed') context.close().catch(() => {});
}

function stopTracks(stream) {
  for (const track of stream?.getTracks() ?? []) {
    track.onended = null;
    track.stop();
  }
}

export function microphoneError(name) {
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Microphone blocked. Open site settings beside the address bar, allow the microphone, then try Start tuning again. Check system permissions if needed.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'Microphone unavailable. Connect an input and try Start tuning again to use your default microphone.';
  }
  return 'Could not start the microphone. Close other apps using it, check your input and try Start tuning again.';
}

export function useAudio({ config, range, strings, a4, slug, track }) {
  const [listening, setListening] = useState(false);
  const [starting, setStarting] = useState(false);
  const [permissionError, setPermissionError] = useState('');
  const [pitch, setPitch] = useState(null);
  const [inputName, setInputName] = useState('Built-in microphone');
  const [showInputs, setShowInputs] = useState(false);
  const [inputs, setInputs] = useState([]);
  const [selectedInput, setSelectedInput] = useState('');
  const [manualString, setManualString] = useState(null);
  const [playingString, setPlayingString] = useState(null);
  const sessionRef = useRef(null);
  const referenceRef = useRef(null);
  const lastReferenceEvent = useRef(-Infinity);
  const targetRef = useRef(null);

  const stopReference = useCallback(() => {
    const reference = referenceRef.current;
    if (!reference) return;
    referenceRef.current = null;
    if (reference.sound) {
      reference.sound.stop();
    }
    if (reference.ownsContext) close(reference.context);
    const session = sessionRef.current;
    if (session) {
      session.muted = false;
      // Flush the reference tail from the input buffer before scoring.
      session.resumeAfter = performance.now() + 250;
    }
    setPlayingString(null);
  }, []);

  const stopListening = useCallback(() => {
    const session = sessionRef.current;
    sessionRef.current = null;
    stopReference();
    session?.disconnect?.();
    stopTracks(session?.stream);
    close(session?.context);
    setListening(false);
    setStarting(false);
    setPitch(null);
  }, [stopReference]);

  const fail = useCallback((error) => {
    stopListening();
    setSelectedInput('');
    setInputName('Default microphone');
    setInputs([]);
    setPermissionError(microphoneError(error.name));
  }, [stopListening]);

  useEffect(() => {
    window.addEventListener('pagehide', stopListening);
    return () => {
      window.removeEventListener('pagehide', stopListening);
      stopListening();
    };
  }, [stopListening]);

  const size = config.sampleSize;
  useMeterEffect(() => {
    targetRef.current = { size, range, strings, a4, slug, track };
    stopReference();
    setManualString(null);
    setPitch(null);
    const session = sessionRef.current;
    if (!session?.source) return;
    session.target = targetRef.current;
    session.filter = createFilter();
    session.progress.reset();
    try {
      connectDetector(session, size, setPitch);
    } catch (error) {
      fail(error);
    }
  }, [size, range, strings, a4, slug, track, stopReference, fail]);

  async function startListening(deviceId = selectedInput) {
    if (sessionRef.current && !sessionRef.current.source) return;
    stopListening();
    setPermissionError('');
    setShowInputs(false);
    const media = navigator.mediaDevices;
    if (!media?.getUserMedia) {
      setPermissionError('Microphone unavailable. Open this page in a browser with microphone support over HTTPS.');
      return;
    }
    setStarting(true);
    const session = { progress: createProgress(), filter: createFilter(), resumeAfter: 0 };
    sessionRef.current = session;
    try {
      // Begin the audio context within the user gesture. A late permission
      // response after navigation must release its tracks immediately.
      session.context = createContext();
      const resumed = session.context.resume().catch(error => {
        if (sessionRef.current === session) fail(error);
      });
      const stream = await media.getUserMedia({
        audio: {
          deviceId: deviceId ? { exact: deviceId } : undefined,
          echoCancellation: false, noiseSuppression: false, autoGainControl: false,
        },
        video: false,
      });
      if (sessionRef.current !== session) return stopTracks(stream);
      session.stream = stream;
      const input = stream.getAudioTracks()[0];
      if (!input || input.readyState === 'ended') throw new DOMException('', 'NotFoundError');
      input.onended = () => {
        if (sessionRef.current === session) fail({ name: 'NotFoundError' });
      };
      await resumed;
      if (sessionRef.current !== session) return;
      session.target = targetRef.current;
      session.source = session.context.createMediaStreamSource(stream);
      connectDetector(session, session.target.size, setPitch);
      const activeId = input.getSettings?.().deviceId || deviceId || '';
      setSelectedInput(activeId);
      setInputName(input.label || 'Default microphone');
      setStarting(false);
      setListening(true);
      track('tuner_started', { tuning: session.target.slug });
      // Device enumeration is optional. A browser can permit capture but
      // deny listing other inputs.
      try {
        const found = await media.enumerateDevices();
        if (sessionRef.current !== session) return;
        const devices = found.filter(device => device.kind === 'audioinput');
        setInputs(devices);
        const name = devices.find(device => device.deviceId === activeId)?.label;
        if (name) setInputName(name);
      } catch {
        if (sessionRef.current === session) setInputs([]);
      }
    } catch (error) {
      if (sessionRef.current === session) fail(error);
    }
  }

  function chooseInput(input, index) {
    setShowInputs(false);
    if (starting || input.deviceId === selectedInput) return;
    setSelectedInput(input.deviceId);
    setInputName(input.label || `Microphone ${index + 1}`);
    if (listening) startListening(input.deviceId);
  }

  const chooseString = useCallback(async (string) => {
    const repeated = referenceRef.current?.string === string;
    stopReference();
    setManualString(string.label);
    if (repeated) return;
    const session = sessionRef.current;
    const reference = { string, ownsContext: !session?.source };
    referenceRef.current = reference;
    if (session) {
      session.muted = true;
      session.filter = createFilter();
      setPitch(null);
    }
    setPlayingString(string.label);
    try {
      const context = reference.ownsContext ? createContext() : session.context;
      reference.context = context;
      if (context.state === 'suspended') await context.resume();
      if (referenceRef.current !== reference) return;
      reference.sound = pluck(context, string, () => {
        if (referenceRef.current !== reference) return;
        reference.sound = null;
        stopReference();
      });
      const now = performance.now();
      if (now - lastReferenceEvent.current >= 2000) {
        lastReferenceEvent.current = now;
        track('reference_tone_played', { tuning: slug });
      }
    } catch {
      if (referenceRef.current !== reference) return;
      stopReference();
      setPermissionError('Could not play audio. Check your browser’s sound permissions and try again.');
    }
  }, [stopReference, slug, track]);

  return {
    listening, starting, permissionError, pitch, inputName, showInputs, setShowInputs,
    inputs, selectedInput, manualString, playingString, chooseString, chooseInput,
    toggleListening: () => listening ? stopListening() : startListening(),
  };
}
