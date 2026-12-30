import { useEffect, useRef, useState } from 'react';
import { AudioManager } from './audio/AudioManager';
import { InputManager } from './input/InputManager';
import { GameEngine } from './render/GameEngine';
import { useGameStore } from './store/gameStore';
import { requestPersistentStorage } from './store/saveStorage';
import { HudOverlay } from './ui/HudOverlay';
import { MainMenu } from './ui/MainMenu';
import { OnlineLobbyModal } from './ui/OnlineLobbyModal';
import { OrientationGuard } from './ui/OrientationGuard';
import { RaceResults } from './ui/RaceResults';
import { TouchControls } from './ui/TouchControls';
import { TrackDraftOverlay } from './ui/TrackDraftOverlay';

export function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const [inputManager, setInputManager] = useState<InputManager | null>(null);
  const audioManagerRef = useRef<AudioManager | null>(null);

  const phase = useGameStore((s) => s.phase);
  const muted = useGameStore((s) => s.muted);
  const startRace = useGameStore((s) => s.startRace);
  const openOnlineLobby = useGameStore((s) => s.openOnlineLobby);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search)
      .get('room')
      ?.toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 4);
    if (code && code.length === 4) {
      openOnlineLobby(code);
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [openOnlineLobby]);

  useEffect(() => {
    audioManagerRef.current?.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    let disposed = false;
    const input = new InputManager();
    const audio = new AudioManager();
    audio.setMuted(useGameStore.getState().muted);
    audioManagerRef.current = audio;
    setInputManager(input);

    const engine = new GameEngine(host, input, audio);
    void engine.init().then(() => {
      if (disposed) {
        engine.dispose();
      }
    });

    return () => {
      disposed = true;
      engine.dispose();
      input.dispose();
      audio.dispose();
      audioManagerRef.current = null;
      setInputManager(null);
    };
  }, []);

  const handleStart = () => {
    audioManagerRef.current?.unlock();
    void requestPersistentStorage();
    startRace();
  };

  const handleOpenOnline = () => {
    audioManagerRef.current?.unlock();
    void requestPersistentStorage();
    openOnlineLobby();
  };

  return (
    <div className="relative h-dvh w-full overflow-clip bg-slate-950">
      <div ref={canvasHostRef} className="h-full w-full" />

      <MainMenu onStart={handleStart} onOpenOnline={handleOpenOnline} />
      <OnlineLobbyModal />
      {phase === 'building' && <TrackDraftOverlay />}
      <HudOverlay />
      {phase === 'finished' && <RaceResults />}
      {inputManager && <TouchControls inputManager={inputManager} />}
      <OrientationGuard />
    </div>
  );
}
