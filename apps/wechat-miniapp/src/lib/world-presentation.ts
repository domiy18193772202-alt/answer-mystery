const themes: Readonly<Record<string, { readonly accent: string; readonly symbol: string }>> = {
  'echo-threshold': { accent: '#b44837', symbol: '策' },
  'shanhai-ink-jade': { accent: '#3d7568', symbol: '山' },
  'journey-west-saffron-cloud': { accent: '#a6632d', symbol: '行' },
  'honor-tactical-cyan': { accent: '#497b80', symbol: '阵' },
  'afterlight-signal-amber': { accent: '#b97835', symbol: '灯' },
  'greek-aegean-marble': { accent: '#5b868c', symbol: 'Ω' },
};

export function presentationForTheme(themeKey: string) {
  return themes[themeKey] ?? { accent: '#8f7554', symbol: '秘' };
}
