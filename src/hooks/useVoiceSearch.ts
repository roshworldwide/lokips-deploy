import { useState, useEffect, useRef } from 'react';

interface VoiceSearchReturn {
  isListening: boolean;
  transcript: string;
  /** Why the last session ended early (user-facing), or null. Cleared on start. */
  error: string | null;
  startListening: () => void;
  stopListening: () => void;
  isSupported: boolean;
}

// SpeechRecognitionErrorEvent.error → what to tell the user. Anything not
// listed (e.g. 'aborted' = they cancelled) closes the modal silently.
const ERROR_MESSAGES: Record<string, string> = {
  'not-allowed': 'Microphone access is blocked. Click the lock icon in the address bar, allow the microphone, and try again.',
  'service-not-allowed': 'Microphone access is blocked for this site. Allow the microphone in your browser settings and try again.',
  'audio-capture': 'No microphone found. Plug one in or check your input device.',
  network: "Couldn't reach the speech service. Check your connection and try again.",
  'no-speech': "Didn't catch that. Try again and speak right after the mic turns red.",
  'language-not-supported': 'Voice search is not available for this language.',
};

export function useVoiceSearch(): VoiceSearchReturn {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    // Check browser support
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    const recognition = new SpeechRecognition();
    recognition.continuous = false;       // Stop after one sentence
    recognition.interimResults = true;    // Show text while speaking
    recognition.lang = 'en-US';           // Language

    recognition.onresult = (event: any) => {
      const current = event.resultIndex;
      const result = event.results[current];
      const text = result[0].transcript;
      setTranscript(text);

      // If final result (user stopped speaking)
      if (result.isFinal) {
        setIsListening(false);
      }
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognition.onerror = (event: any) => {
      console.error('Voice search error:', event.error);
      // The popup used to just vanish here with no explanation — keep it open
      // with the reason instead (see the listening overlay in Marketplace).
      setError(ERROR_MESSAGES[event.error] ?? null);
      setIsListening(false);
    };

    recognitionRef.current = recognition;

    return () => {
      recognition.abort();
    };
  }, []);

  function startListening() {
    if (recognitionRef.current && !isListening) {
      setTranscript('');
      setError(null);
      // start() throws InvalidStateError if a previous session hasn't fully
      // ended yet; don't flip to "listening" with no recognizer running.
      try {
        recognitionRef.current.start();
        setIsListening(true);
      } catch (err) {
        console.error('Voice search start failed:', err);
        recognitionRef.current.abort();
        setIsListening(false);
      }
    }
  }

  function stopListening() {
    setError(null);
    if (recognitionRef.current && isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    }
  }

  // Check if browser supports voice (memoized to prevent re-calculation)
  const isSupported = !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

  return { isListening, transcript, error, startListening, stopListening, isSupported };
}