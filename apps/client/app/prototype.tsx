'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { QUESTIONS } from './answer-record';
import { MysteryScreen } from './_components/archive/mystery-screen';
import { CollectionScreen } from './_components/collection/collection-screen';
import {
  activeNavigationForScreen,
  ASSET_ROOT,
  isArchiveScreen,
  NAVIGATION_PATHS,
  screenFromPath,
  shouldShowBottomNavigation,
  WORLDS,
  worldFromPath,
  type MotionMode,
  type NavigationId,
  type World,
  type WorldId,
} from './_components/client-contract';
import { HomeScreen } from './_components/home/home-screen';
import { ResultRevealScreen, ResultScreen, ShareScreen } from './_components/result/result-screens';
import { BottomNavigation } from './_components/shared/client-ui';
import { QuestionScreen, TestIntroScreen } from './_components/test/test-screens';
import { WorldEntryScreen, WorldsScreen, WorldTransition } from './_components/world/world-screens';

export default function Prototype({
  initialPath = '/',
  initialMotion = 'system',
}: {
  initialPath?: string;
  initialMotion?: MotionMode;
}) {
  const [path, setPath] = useState(initialPath);
  const [worldId, setWorldId] = useState<WorldId>(() => worldFromPath(initialPath));
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState<Array<number | null>>(() => QUESTIONS.map(() => null));
  const [saved, setSaved] = useState(false);
  const [recordOpen, setRecordOpen] = useState(false);
  const [liveMessage, setLiveMessage] = useState('');
  const [reducedMotion, setReducedMotion] = useState(initialMotion === 'reduced');
  const [transitionWorld, setTransitionWorld] = useState<World | null>(null);
  const transitionTimer = useRef<number | null>(null);

  const screen = screenFromPath(path);
  const world = WORLDS[worldId];
  const archive = isArchiveScreen(screen);

  useEffect(() => {
    if (initialMotion !== 'system') {
      return;
    }

    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotion = () => setReducedMotion(media.matches);
    syncMotion();
    media.addEventListener('change', syncMotion);
    return () => media.removeEventListener('change', syncMotion);
  }, [initialMotion]);

  useEffect(() => {
    const handlePopState = () => {
      const nextPath = window.location.pathname;
      setPath(nextPath);
      setWorldId(worldFromPath(nextPath));
      window.scrollTo({ top: 0, behavior: 'auto' });
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(
    () => () => {
      if (transitionTimer.current !== null) window.clearTimeout(transitionTimer.current);
    },
    [],
  );

  const commitNavigation = useCallback((nextPath: string) => {
    window.history.pushState({}, '', nextPath);
    setPath(nextPath);
    setWorldId(worldFromPath(nextPath));
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const navigate = useCallback(
    (nextPath: string, withWorldTransition = false) => {
      if (!withWorldTransition) {
        commitNavigation(nextPath);
        return;
      }

      const nextWorld = WORLDS[worldFromPath(nextPath)];
      setTransitionWorld(nextWorld);
      const duration = reducedMotion ? 120 : 920;
      transitionTimer.current = window.setTimeout(() => {
        commitNavigation(nextPath);
        setTransitionWorld(null);
      }, duration);
    },
    [commitNavigation, reducedMotion],
  );

  const navigateWorld = useCallback(
    (nextWorld: WorldId) => {
      setWorldId(nextWorld);
      navigate(WORLDS[nextWorld].path, true);
    },
    [navigate],
  );

  const navigateBottom = (id: NavigationId) => navigate(NAVIGATION_PATHS[id]);

  const activeNavigation = useMemo(() => activeNavigationForScreen(screen), [screen]);

  const selectAnswer = (choice: number) => {
    setAnswers((current) =>
      current.map((answer, index) => (index === questionIndex ? choice : answer)),
    );
  };

  const nextQuestion = () => {
    if (answers[questionIndex] === null) return;
    if (questionIndex < QUESTIONS.length - 1) {
      setQuestionIndex((current) => current + 1);
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    navigate('/result/reveal');
  };

  const previousQuestion = () => {
    if (questionIndex > 0) setQuestionIndex((current) => current - 1);
  };

  const goToResult = useCallback(() => commitNavigation('/result'), [commitNavigation]);

  const saveResult = () => {
    setSaved(true);
    setLiveMessage('诸葛亮身份已保存到我的秘境。');
    navigate('/my-mystery');
  };

  const downloadShareImage = () => {
    const link = document.createElement('a');
    link.href = `${ASSET_ROOT}/share-result-optimized.png`;
    link.download = 'answer-mystery-zhuge-liang-87.png';
    link.click();
    setLiveMessage('分享图片已开始保存。');
  };

  let content;
  if (screen === 'home') {
    content = <HomeScreen onNavigate={navigate} onWorld={navigateWorld} />;
  } else if (screen === 'world') {
    content = (
      <WorldEntryScreen
        onBack={() => navigate('/worlds')}
        onHome={() => navigate('/')}
        onStart={() => navigate('/test/intro')}
        onUnavailable={() => {
          setLiveMessage(`${world.title}使用同一套 Client Core；本 Gate 仅开放三国演示题。`);
          navigate('/worlds');
        }}
        world={world}
      />
    );
  } else if (screen === 'intro') {
    content = (
      <TestIntroScreen
        onBack={() => navigate(WORLDS.sanguo.path)}
        onHome={() => navigate('/')}
        onStart={() => {
          setWorldId('sanguo');
          setQuestionIndex(0);
          navigate('/test/question/1');
        }}
      />
    );
  } else if (screen === 'question') {
    content = (
      <QuestionScreen
        index={questionIndex}
        onBack={() => navigate(WORLDS.sanguo.path)}
        onNext={nextQuestion}
        onPrevious={previousQuestion}
        onSelect={selectAnswer}
        selected={answers[questionIndex]}
      />
    );
  } else if (screen === 'reveal') {
    content = <ResultRevealScreen onComplete={goToResult} reducedMotion={reducedMotion} />;
  } else if (screen === 'result') {
    content = (
      <ResultScreen
        answers={answers}
        onHome={() => navigate('/')}
        onSave={saveResult}
        onShare={() => navigate('/result/share')}
        onToggleRecord={() => setRecordOpen((current) => !current)}
        recordOpen={recordOpen}
      />
    );
  } else if (screen === 'share') {
    content = (
      <ShareScreen
        onBack={() => navigate('/result')}
        onDownload={downloadShareImage}
        onHome={() => navigate('/')}
        onSharePlaceholder={() =>
          setLiveMessage('真实微信分享将在后续 Gate 接入；本 Prototype 不请求权限。')
        }
      />
    );
  } else if (screen === 'mystery') {
    content = (
      <MysteryScreen
        onHome={() => navigate('/')}
        onWorlds={() => navigate('/worlds')}
        saved={saved}
      />
    );
  } else if (screen === 'collection') {
    content = (
      <CollectionScreen onHome={() => navigate('/')} onWorlds={() => navigate('/worlds')} />
    );
  } else {
    content = <WorldsScreen onHome={() => navigate('/')} onWorld={navigateWorld} />;
  }

  const showBottomNavigation = shouldShowBottomNavigation(screen);

  return (
    <div
      className={`prototype-shell ${archive ? 'theme-archive' : 'theme-immersive'} ${world.className} motion-${initialMotion}`}
    >
      <a className="skip-link" href="#main-content">
        跳到主要内容
      </a>
      {content}
      {showBottomNavigation ? (
        <BottomNavigation active={activeNavigation} onNavigate={navigateBottom} />
      ) : null}
      {transitionWorld ? <WorldTransition world={transitionWorld} /> : null}
      <p aria-live="polite" className="sr-only">
        {liveMessage}
      </p>
    </div>
  );
}
