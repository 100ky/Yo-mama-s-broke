import { useEffect, useRef, useState } from 'react';
import { AudioManager } from './audio/AudioManager';
import { InputManager } from './input/InputManager';
import { requestTiltPermission } from './input/tiltSteering';
import { GameEngine } from './render/GameEngine';
import { useGameStore } from './store/gameStore';
import { requestPersistentStorage } from './store/saveStorage';
import { HudOverlay } from './ui/HudOverlay';
import { MainMenu } from './ui/MainMenu';
import {
  acquireScreenWakeLock,
  enterMobileFullscreen,
  isCoarsePointer,
  isFullscreenActive,
  isFullscreenSupported,
} from './ui/mobileFullscreen';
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

  useEffect(() => {
    const preventContextMenu = (event: MouseEvent) => {
      event.preventDefault();
    };
    window.addEventListener('contextmenu', preventContextMenu);
    return () => {
      window.removeEventListener('contextmenu', preventContextMenu);
    };
  }, []);

  useEffect(() => {
    if (phase !== 'racing' || !isCoarsePointer()) return;
    const releaseWakeLock = acquireScreenWakeLock();

    if (!window.history.state?.inRace) {
      window.history.pushState({ inRace: true }, '');
    }
    const handlePopState = () => {
      const {
        phase: currentPhase,
        online,
        togglePause,
      } = useGameStore.getState();
      if (currentPhase === 'racing' && online === null) {
        togglePause();
      }
    };
    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      releaseWakeLock();
    };
  }, [phase]);

  const prepareMobileRace = () => {
    if (!isCoarsePointer()) return;
    if (isFullscreenSupported() && !isFullscreenActive()) {
      void enterMobileFullscreen();
    }
    if (useGameStore.getState().touchSteerMode === 'tilt') {
      void requestTiltPermission();
    }
  };

  const handleStart = () => {
    audioManagerRef.current?.unlock();
    void requestPersistentStorage();
    prepareMobileRace();
    startRace();
  };

  const handleOpenOnline = () => {
    audioManagerRef.current?.unlock();
    void requestPersistentStorage();
    if (isCoarsePointer() && isFullscreenSupported() && !isFullscreenActive()) {
      void enterMobileFullscreen();
    }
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
