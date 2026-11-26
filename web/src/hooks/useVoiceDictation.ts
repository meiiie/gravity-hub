import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

interface SpeechRecLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechCtor(): (new () => SpeechRecLike) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecLike;
    webkitSpeechRecognition?: new () => SpeechRecLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function useVoiceDictation(onTranscript: (spoken: string) => void) {
  const speechRef = useRef<SpeechRecLike | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  const [listening, setListening] = useState(false);
  const hasSpeech = useMemo(() => Boolean(getSpeechCtor()), []);

  useEffect(() => {
    return () => {
      speechRef.current?.stop();
    };
  }, []);

  const toggleVoice = useCallback(() => {
    if (listening) {
      speechRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = getSpeechCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = 'vi-VN';
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (ev) => {
      let spoken = '';
      for (let i = 0; i < ev.results.length; i += 1) {
        spoken += ev.results[i][0].transcript;
      }
      if (spoken.trim()) {
        onTranscriptRef.current(spoken.trim());
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    speechRef.current = rec;
    setListening(true);
    rec.start();
  }, [listening]);

  return { hasSpeech, listening, toggleVoice };
}
