'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  activeNavigationForScreen,
  isArchiveScreen,
  NAVIGATION_PATHS,
  screenFromPath,
  shouldShowBottomNavigation,
  type MotionMode,
  type NavigationId,
} from './_components/client-contract';
import { HomeScreen } from './_components/home/home-screen';
import { DesktopNavigation } from './_components/navigation/client-chrome';
import {
  ResultRevealScreen,
  ResultScreen,
  ResultUnavailableScreen,
  ShareScreen,
} from './_components/result/result-screens';
import { BottomNavigation, CatalogStatus } from './_components/shared/client-ui';
import { QuestionScreen, TestIntroScreen } from './_components/test/test-screens';
import { WorldEntryScreen, WorldsScreen, WorldTransition } from './_components/world/world-screens';
import {
  questionIndexFromPath,
  resultPath,
  runtimeWorldForPath,
  testIntroPath,
  testQuestionPath,
  testSlugFromPath,
  worldSlugFromPath,
  type RuntimeWorld,
} from './_lib/published-client';
import { usePublishedCatalog } from './_lib/use-published-catalog';
import { usePublishedGuestAttempt } from './_lib/use-published-guest-attempt';
import { GrowthPageEvents } from './_lib/growth-client';
import { SessionRecovery } from './_components/growth/session-recovery';
import { GrowthRoute, isGrowthScreen } from './_components/growth/growth-route';
import { AccountScreen } from './_components/account/account-screen';
import { PolicyScreen } from './_components/account/policy-screen';
import { beginAccountSaveJourney, useAccountIdentity } from './_lib/account-client';

export default function Prototype({
  initialPath = '/',
  initialMotion = 'system',
}: {
  initialPath?: string;
  initialMotion?: MotionMode;
}) {
  const [path, setPath] = useState(initialPath);
  const [selectedTestSlug, setSelectedTestSlug] = useState(
    () => testSlugFromPath(initialPath) ?? 'three-kingdoms',
  );
  const [recordOpen, setRecordOpen] = useState(false);
  const [liveMessage, setLiveMessage] = useState('');
  const [reducedMotion, setReducedMotion] = useState(initialMotion === 'reduced');
  const [transitionWorld, setTransitionWorld] = useState<RuntimeWorld | null>(null);
  const transitionTimer = useRef<number | null>(null);
  const catalog = usePublishedCatalog();
  const quiz = usePublishedGuestAttempt(selectedTestSlug);
  const account = useAccountIdentity();
  const moveToQuestion = quiz.moveToQuestion;
  const screen = screenFromPath(path);

  const world = useMemo(
    () => runtimeWorldForPath(catalog.worlds, path, selectedTestSlug),
    [catalog.worlds, path, selectedTestSlug],
  );

  // Synchronize test selection with routing and late catalog loads during render.
  const catalogKey = catalog.worlds.map((world) => world.id).join(',');
  const [syncAnchor, setSyncAnchor] = useState(() => ({ path, catalogKey }));
  if (syncAnchor.path !== path || syncAnchor.catalogKey !== catalogKey) {
    setSyncAnchor({ path, catalogKey });
    const nextTestSlug =
      testSlugFromPath(path) ??
      catalog.worlds.find(
        (candidate) => candidate.path === path || candidate.slug === worldSlugFromPath(path),
      )?.testSlug;
    if (nextTestSlug) setSelectedTestSlug(nextTestSlug);
  }

  useEffect(() => {
    if (initialMotion !== 'system') return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotion = () => setReducedMotion(media.matches);
    syncMotion();
    media.addEventListener('change', syncMotion);
    return () => media.removeEventListener('change', syncMotion);
  }, [initialMotion]);

  useEffect(() => {
    const handlePopState = () => {
      setPath(window.location.pathname);
      window.scrollTo({ top: 0, behavior: 'auto' });
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (!quiz.ready || !quiz.definition || screen !== 'question') return;
    const requested = questionIndexFromPath(path, quiz.definition.questions.length);
    if (requested !== null && requested !== quiz.attempt.currentQuestionIndex) {
      moveToQuestion(requested);
      return;
    }
    const canonicalPath = testQuestionPath(
      quiz.definition.test.slug,
      quiz.attempt.currentQuestionIndex + 1,
    );
    if (path !== canonicalPath) window.history.replaceState({}, '', canonicalPath);
  }, [
    moveToQuestion,
    path,
    quiz.attempt.currentQuestionIndex,
    quiz.definition,
    quiz.ready,
    screen,
  ]);

  useEffect(
    () => () => {
      if (transitionTimer.current !== null) window.clearTimeout(transitionTimer.current);
    },
    [],
  );

  const commitNavigation = useCallback((nextPath: string) => {
    window.history.pushState({}, '', nextPath);
    setPath(nextPath);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const navigate = useCallback(
    (nextPath: string, withWorldTransition = false) => {
      if (!withWorldTransition) {
        commitNavigation(nextPath);
        return;
      }
      const nextWorld =
        catalog.worlds.find((candidate) => candidate.path === nextPath) ??
        catalog.worlds.find((candidate) => candidate.slug === worldSlugFromPath(nextPath));
      if (nextWorld) setTransitionWorld(nextWorld);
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
    [catalog.worlds, commitNavigation, reducedMotion],
  );

  const navigateWorld = useCallback(
    (nextWorld: RuntimeWorld) => {
      if (nextWorld.testSlug) setSelectedTestSlug(nextWorld.testSlug);
      navigate(nextWorld.path, true);
    },
    [navigate],
  );

  const navigateBottom = (id: NavigationId) => navigate(NAVIGATION_PATHS[id]);
  const activeNavigation = useMemo(() => activeNavigationForScreen(screen), [screen]);
  const showPrimaryNavigation = shouldShowBottomNavigation(screen);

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
      // Interrupted motion must not block navigation.
    } finally {
      animation.cancel();
    }
  }, [reducedMotion]);

  const nextQuestion = async () => {
    if (!quiz.selectedOptionId || !quiz.definition) return;
    const currentIndex = quiz.attempt.currentQuestionIndex;
    if (currentIndex < quiz.definition.questions.length - 1) {
      const nextIndex = currentIndex + 1;
      await leaveQuestion();
      quiz.moveToQuestion(nextIndex);
      commitNavigation(testQuestionPath(selectedTestSlug, nextIndex + 1));
      return;
    }
    if (await quiz.complete()) navigate(resultPath(selectedTestSlug, 'reveal'));
  };

  const previousQuestion = async () => {
    const currentIndex = quiz.attempt.currentQuestionIndex;
    if (currentIndex === 0) return;
    const previousIndex = currentIndex - 1;
    await leaveQuestion();
    quiz.moveToQuestion(previousIndex);
    commitNavigation(testQuestionPath(selectedTestSlug, previousIndex + 1));
  };
  const goToResult = useCallback(
    () => commitNavigation(resultPath(selectedTestSlug)),
    [commitNavigation, selectedTestSlug],
  );
  const retake = quiz.retake;
  const startRetake = useCallback(() => {
    void retake().then((questionIndex) => {
      if (questionIndex !== null) navigate(testQuestionPath(selectedTestSlug, questionIndex + 1));
    });
  }, [navigate, retake, selectedTestSlug]);

  const readyDefinition = quiz.definition?.test.slug === selectedTestSlug ? quiz.definition : null;
  let content;
  if (
    screen === 'account' ||
    screen === 'account-register' ||
    screen === 'account-login' ||
    screen === 'account-recover' ||
    screen === 'account-cancellation'
  ) {
    content = (
      <AccountScreen
        identity={account.identity}
        identityLoading={account.loading}
        mode={
          screen === 'account-register'
            ? 'register'
            : screen === 'account-login'
              ? 'login'
              : screen === 'account-recover'
                ? 'recover'
                : screen === 'account-cancellation'
                  ? 'cancellation'
                  : 'overview'
        }
        onIdentityChange={account.refresh}
        onNavigate={navigate}
      />
    );
  } else if (screen === 'privacy' || screen === 'terms' || screen === 'support') {
    content = <PolicyScreen screen={screen} onNavigate={navigate} />;
  } else if (isGrowthScreen(screen)) {
    content = (
      <GrowthRoute
        key={path}
        screen={screen}
        path={path}
        worlds={catalog.worlds}
        onNavigate={navigate}
        onRetake={startRetake}
      />
    );
  } else if (catalog.worlds.length === 0) {
    content = <CatalogStatus loading={catalog.loading} onRetry={catalog.retry} />;
  } else if (screen === 'home') {
    content = <HomeScreen onNavigate={navigate} onWorld={navigateWorld} worlds={catalog.worlds} />;
  } else if (screen === 'world' && world) {
    content = (
      <WorldEntryScreen
        onBenefits={() => navigate('/my-mystery/benefits')}
        definition={world.testSlug === readyDefinition?.test.slug ? readyDefinition : null}
        onBack={() => navigate('/worlds')}
        onHome={() => navigate('/')}
        onStart={() => {
          if (!world.testSlug) return;
          setSelectedTestSlug(world.testSlug);
          navigate(testIntroPath(world.testSlug));
        }}
        onUnavailable={() => {
          setLiveMessage(`${world.title}尚在准备中；请先选择可以进入的秘境。`);
          navigate('/worlds');
        }}
        world={world}
      />
    );
  } else if (screen === 'intro' && readyDefinition && world) {
    content = (
      <TestIntroScreen
        definition={readyDefinition}
        error={
          quiz.runtimeError?.kind === 'session' || quiz.runtimeError?.kind === 'load'
            ? quiz.runtimeError.message
            : null
        }
        onBack={() => navigate(world.path)}
        onHome={() => navigate('/')}
        onStart={() => {
          void quiz.begin().then((questionIndex) => {
            if (questionIndex !== null)
              navigate(testQuestionPath(selectedTestSlug, questionIndex + 1));
          });
        }}
        ready={quiz.ready}
        starting={quiz.starting}
      />
    );
  } else if (screen === 'question' && readyDefinition) {
    content = (
      <QuestionScreen
        presentedQuestion={quiz.currentQuestion}
        response={
          quiz.attempt.answers.find((a) => a.questionId === quiz.currentQuestion?.id)?.response
        }
        onResponse={quiz.selectTypedResponse}
        branchState={quiz.branchState}
        definition={readyDefinition}
        error={
          quiz.runtimeError?.kind === 'save' || quiz.runtimeError?.kind === 'complete'
            ? quiz.runtimeError.message
            : null
        }
        index={quiz.attempt.currentQuestionIndex}
        onBack={() => navigate(world?.path ?? '/worlds')}
        onNext={nextQuestion}
        onPrevious={previousQuestion}
        onRetry={quiz.runtimeError?.kind === 'save' ? quiz.retryAnswer : undefined}
        onSelect={quiz.selectCurrentAnswer}
        saving={quiz.saving || quiz.completing}
        selectedOptionId={quiz.selectedOptionId}
        worldImage={world?.image ?? ''}
      />
    );
  } else if (screen === 'reveal' && quiz.ready && quiz.result && world) {
    content = (
      <ResultRevealScreen
        onComplete={goToResult}
        reducedMotion={reducedMotion}
        result={quiz.result}
        world={world}
      />
    );
  } else if (screen === 'result' && quiz.ready && quiz.result && readyDefinition && world) {
    content = (
      <ResultScreen
        attemptId={quiz.attempt.serverAttemptId}
        answers={quiz.attempt.answers}
        claimedFromGuest={quiz.claimedFromGuest}
        definition={readyDefinition}
        accountSaveEnabled={account.identity?.credentialAuthAvailable ?? false}
        onCollection={() => navigate('/collection')}
        onHome={() => navigate('/')}
        onMystery={() => navigate('/my-mystery')}
        onRetake={startRetake}
        onSave={() => {
          beginAccountSaveJourney();
          navigate('/account/register');
        }}
        onToggleRecord={() => setRecordOpen((current) => !current)}
        recordOpen={recordOpen}
        result={quiz.result}
        saved={quiz.saved}
        world={world}
      />
    );
  } else if (screen === 'share' && quiz.ready && quiz.result && world) {
    content = (
      <ShareScreen
        attemptId={quiz.attempt.serverAttemptId}
        onBack={() => navigate(resultPath(selectedTestSlug))}
        onHome={() => navigate('/')}
        result={quiz.result}
        world={world}
      />
    );
  } else if (screen === 'worlds') {
    content = (
      <WorldsScreen onHome={() => navigate('/')} onWorld={navigateWorld} worlds={catalog.worlds} />
    );
  } else if (quiz.ready) {
    content = (
      <ResultUnavailableScreen
        onHome={() => navigate('/')}
        onRestart={() => navigate(testIntroPath(selectedTestSlug))}
        questionCount={readyDefinition?.questions.length}
      />
    );
  } else {
    content = (
      <main aria-live="polite" className="runtime-loading" id="main-content">
        正在读取秘境…
      </main>
    );
  }

  return (
    <div
      className={`prototype-shell ${isArchiveScreen(screen) ? 'theme-archive' : 'theme-immersive'} ${world?.className ?? ''} motion-${initialMotion} ${showPrimaryNavigation ? 'has-primary-navigation' : ''}`}
    >
      <a className="skip-link" href="#main-content">
        跳到主要内容
      </a>
      {showPrimaryNavigation ? (
        <DesktopNavigation
          active={activeNavigation}
          authenticated={account.identity?.state === 'AUTHENTICATED'}
          onAccount={() =>
            navigate(account.identity?.state === 'AUTHENTICATED' ? '/account' : '/account/login')
          }
          onHome={() => navigate('/')}
          onNavigate={navigateBottom}
        />
      ) : null}
      {content}
      <SessionRecovery />
      <GrowthPageEvents
        path={path}
        worldSlug={world?.slug}
        resultReady={quiz.ready && Boolean(quiz.result)}
        showSave={!quiz.saved}
      />
      {showPrimaryNavigation ? (
        <BottomNavigation active={activeNavigation} onNavigate={navigateBottom} />
      ) : null}
      {transitionWorld ? <WorldTransition world={transitionWorld} /> : null}
      <p aria-live="polite" className="sr-only">
        {liveMessage}
      </p>
    </div>
  );
}
