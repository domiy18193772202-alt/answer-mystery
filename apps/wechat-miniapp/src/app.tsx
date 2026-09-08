import type { PropsWithChildren } from 'react';
import { useLaunch } from '@tarojs/taro';
import './app.css';

export default function App({ children }: PropsWithChildren) {
  useLaunch(() => {
    if (__ANSWER_MYSTERY_EXPLICIT_DEBUG__) {
      // LOCAL_REVIEW only. Never log answers, credentials, identity codes, or internal IDs.
      console.info('[答案秘境] 本地审查调试已显式开启');
    }
  });
  return children;
}
