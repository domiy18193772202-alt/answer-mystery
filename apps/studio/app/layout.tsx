import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import './productization.css';
import './operations-shell.css';

export const metadata: Metadata = {
  title: '答案秘境运营后台',
  description: '答案秘境内容、用户、增长与商业运营工作台',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
