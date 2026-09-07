'use client';
import type { RuntimeWorld } from '../../_lib/published-client';
import type { ScreenId } from '../client-contract';
import { PublicShareScreen } from './public-share-screen';
import { EnergyScreen } from './energy-screen';
import { CheckoutScreen, CommerceScreen } from './commerce-screen';
import { MysteryScreen } from '../archive/mystery-screen';
import { CollectionScreen } from '../collection/collection-screen';
import { HistoricalResultScreen } from './historical-result-screen';

export function isGrowthScreen(screen: ScreenId) {
  return [
    'public-share',
    'energy',
    'benefits',
    'checkout',
    'mystery',
    'historical-result',
    'collection',
  ].includes(screen);
}
export function GrowthRoute({
  screen,
  path,
  worlds,
  onNavigate,
  onRetake,
}: {
  screen: ScreenId;
  path: string;
  worlds: readonly RuntimeWorld[];
  onNavigate: (path: string) => void;
  onRetake: () => void;
}) {
  if (screen === 'public-share')
    return <PublicShareScreen code={path.split('/')[2]!} worlds={worlds} onNavigate={onNavigate} />;
  if (screen === 'energy') return <EnergyScreen onNavigate={onNavigate} />;
  if (screen === 'benefits')
    return (
      <CommerceScreen
        onNavigate={onNavigate}
        productId={path.startsWith('/offer/') ? path.split('/')[2] : undefined}
      />
    );
  if (screen === 'checkout')
    return <CheckoutScreen orderId={path.split('/')[2] ?? ''} onNavigate={onNavigate} />;
  if (screen === 'historical-result')
    return (
      <HistoricalResultScreen
        attemptId={path.split('/')[3] ?? ''}
        worlds={worlds}
        onNavigate={onNavigate}
      />
    );
  if (screen === 'mystery')
    return (
      <MysteryScreen
        onNavigate={onNavigate}
        worlds={worlds}
        profileOnly={path === '/my-mystery/profile'}
        timelineOnly={path === '/my-mystery/timeline'}
        onHome={() => onNavigate('/')}
        onRetake={onRetake}
        onWorlds={() => onNavigate('/worlds')}
      />
    );
  if (screen === 'collection')
    return (
      <CollectionScreen
        onHome={() => onNavigate('/')}
        onWorlds={() => onNavigate('/worlds')}
        worlds={worlds}
      />
    );
  return null;
}
