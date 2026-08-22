import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { StudioShell } from './_components/studio-shell';
import './globals.css';

export const metadata: Metadata = {
  title: '答案秘境 Studio',
  description: '答案秘境 Studio Gate 1C 核心交互原型',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>
        <StudioShell>{children}</StudioShell>
      </body>
    </html>
  );
}
