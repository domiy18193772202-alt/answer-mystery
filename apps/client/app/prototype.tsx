'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MysteryScreen } from './_components/archive/mystery-screen';
import { CollectionScreen } from './_components/collection/collection-screen';
import {
  activeNavigationForScreen,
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
import {
  ResultRevealScreen,
  ResultScreen,
  ResultUnavailableScreen,
  ShareScreen,
} from './_components/result/result-screens';
import { BottomNavigation } from './_components/shared/client-ui';
import { QuestionScreen, TestIntroScreen } from './_components/test/test-screens';
import { WorldEntryScreen, WorldsScreen, WorldTransition } from './_components/world/world-screens';
import { useThreeKingdomsGuestAttempt } from './_lib/use-three-kingdoms-guest-attempt';
import { FORMAL_THREE_KINGDOMS_CONTENT } from './_lib/three-kingdoms-integration';

function questionIndexFromPath(path: string) {
  const match = /^\/test\/question\/(\d+)$/.exec(path);
  if (!match) return null;
  const index = Number(match[1]) - 1;
  return Number.isInteger(index) &&
    index >= 0 &&
    index < FORMAL_THREE_KINGDOMS_CONTENT.test.questions.length
    ? index
    : null;
}

export default function Prototype({
  initialPath = '/',
  initialMotion = 'system',
}: {
  initialPath?: string;
  initialMotion?: MotionMode;
}) {
  const [path, setPath] = useState(initialPath);
  const [worldId, setWorldId] = useState<WorldId>(() => worldFromPath(initialPath));
  const [recordOpen, setRecordOpen] = useState(false);
  const [liveMessage, setLiveMessage] = useState('');
  const [reducedMotion, setReducedMotion] = useState(initialMotion === 'reduced');
  const [transitionWorld, setTransitionWorld] = useState<World | null>(null);
  const transitionTimer = useRef<number | null>(null);
  const quiz = useThreeKingdomsGuestAttempt();
  const moveToQuestion = quiz.moveToQuestion;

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
      const nextQuestionIndex = questionIndexFromPath(nextPath);
      if (nextQuestionIndex !== null) moveToQuestion(nextQuestionIndex);
      setPath(nextPath);
      setWorldId(worldFromPath(nextPath));
      window.scrollTo({ top: 0, behavior: 'auto' });
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [moveToQuestion]);

  useEffect(() => {
    if (!quiz.ready || screen !== 'question') return;
    const canonicalPath = `/test/question/${quiz.attempt.currentQuestionIndex + 1}`;
    if (path === canonicalPath) return;
    window.history.replaceState({}, '', canonicalPath);
  }, [path, quiz.attempt.currentQuestionIndex, quiz.ready, screen]);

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
      if (transitionTimer.current !== null) window.clearTimeout(transitionTimer.current);
      commitNavigation(nextPath);
      if (reducedMotion) {
        setTransitionWorld(null);
        return;
      }
      const duration = 1150;
      transitionTimer.current = window.setTimeout(() => {
        setTransitionWorld(null);
        transitionTimer.current = null;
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

  const leaveQuestion = useCallback(async () => {
    if (reducedMotion) return;
    const questionCard = document.querySelector<HTMLElement>('.question-card');
    if (!questionCard) return;
    const animation = questionCard.animate(
      [
        { opacity: 1, transform: 'translateY(0)' },
        { opacity: 0, transform: 'translateY(-6px)' },
      ],
      { duration: 90, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' },
    );
    try {
      await animation.finished;
    } catch {
      // Navigation remains safe if the visual transition is interrupted.
    } finally {
      animation.cancel();
    }
  }, [reducedMotion]);

  const nextQuestion = async () => {
    if (!quiz.selectedOptionId) return;
    const currentIndex = quiz.attempt.currentQuestionIndex;
    if (currentIndex < FORMAL_THREE_KINGDOMS_CONTENT.test.questions.length - 1) {
      const nextIndex = currentIndex + 1;
      await leaveQuestion();
      quiz.moveToQuestion(nextIndex);
      commitNavigation(`/test/question/${nextIndex + 1}`);
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    if (await quiz.complete()) navigate('/result/reveal');
  };

  const previousQuestion = async () => {
    const currentIndex = quiz.attempt.currentQuestionIndex;
    if (currentIndex === 0) return;
    const previousIndex = currentIndex - 1;
    await leaveQuestion();
    quiz.moveToQuestion(previousIndex);
    commitNavigation(`/test/question/${previousIndex + 1}`);
  };

  const goToResult = useCallback(() => commitNavigation('/result'), [commitNavigation]);
  const retake = quiz.retake;
  const startRetake = useCallback(() => {
    void retake().then((questionIndex) => {
      if (questionIndex !== null) navigate(`/test/question/${questionIndex + 1}`);
    });
  }, [navigate, retake]);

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
          setLiveMessage(`${world.title}尚在筹备中；当前可完整探索三国秘境。`);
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
          void quiz.begin().then((questionIndex) => {
            if (questionIndex !== null) navigate(`/test/question/${questionIndex + 1}`);
          });
        }}
        ready={quiz.ready}
        starting={quiz.starting}
        error={
          quiz.runtimeError?.kind === 'session' || quiz.runtimeError?.kind === 'load'
            ? quiz.runtimeError.message
            : null
        }
      />
    );
  } else if (screen === 'question') {
    content = (
      <QuestionScreen
        index={quiz.attempt.currentQuestionIndex}
        onBack={() => navigate(WORLDS.sanguo.path)}
        onNext={nextQuestion}
        onPrevious={previousQuestion}
        onSelect={quiz.selectCurrentAnswer}
        selectedOptionId={quiz.selectedOptionId}
        saving={quiz.saving || quiz.completing}
        error={
          quiz.runtimeError?.kind === 'save' || quiz.runtimeError?.kind === 'complete'
            ? quiz.runtimeError.message
            : null
        }
        onRetry={quiz.runtimeError?.kind === 'save' ? quiz.retryAnswer : undefined}
      />
    );
  } else if (screen === 'reveal') {
    content = quiz.ready ? (
      quiz.result ? (
        <ResultRevealScreen
          onComplete={goToResult}
          reducedMotion={reducedMotion}
          result={quiz.result}
        />
      ) : (
        <ResultUnavailableScreen
          onHome={() => navigate('/')}
          onRestart={() => navigate('/test/intro')}
        />
      )
    ) : null;
  } else if (screen === 'result') {
    content =
      quiz.ready && quiz.result ? (
        <ResultScreen
          answers={quiz.attempt.answers}
          onHome={() => navigate('/')}
          onToggleRecord={() => setRecordOpen((current) => !current)}
          recordOpen={recordOpen}
          result={quiz.result}
          onSave={() => void quiz.saveToMystery()}
          onMystery={() => navigate('/my-mystery')}
          onCollection={() => navigate('/collection')}
          onRetake={startRetake}
          saved={quiz.saved}
          claiming={quiz.claiming}
          claimedFromGuest={quiz.claimedFromGuest}
          claimError={quiz.claimError}
          mockAuthEnabled={process.env.NODE_ENV !== 'production'}
        />
      ) : quiz.ready ? (
        <ResultUnavailableScreen
          onHome={() => navigate('/')}
          onRestart={() => navigate('/test/intro')}
        />
      ) : null;
  } else if (screen === 'share') {
    content =
      quiz.ready && quiz.result ? (
        <ShareScreen
          onBack={() => navigate('/result')}
          onHome={() => navigate('/')}
          onSharePlaceholder={() =>
            setLiveMessage('分享功能尚未开放；当前页面不会请求外部应用权限。')
          }
          result={quiz.result}
        />
      ) : quiz.ready ? (
        <ResultUnavailableScreen
          onHome={() => navigate('/')}
          onRestart={() => navigate('/test/intro')}
        />
      ) : null;
  } else if (screen === 'mystery') {
    content = (
      <MysteryScreen
        onHome={() => navigate('/')}
        onRetake={startRetake}
        onWorlds={() => navigate('/worlds')}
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
