import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '../../../packages/ui/src/tokens.css';
import './globals.css';

export const metadata: Metadata = {
  title: '答案秘境｜回响门庭',
  description: '不同世界，正在拼出此刻的你。答案秘境 Gate 1B Client Core Prototype。',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
