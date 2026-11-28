import React, { createContext, useContext } from 'react';

export type AppLanguage = 'ko' | 'en';

interface I18nContextValue {
  lang: AppLanguage;
  isEn: boolean;
  tr: (ko: string, en: string) => string;
  posLabel: (pos?: string | null) => string;
  handLabel: (hand?: string | null) => string;
  genderLabel: (g?: string | null) => string;
  categoryLabel: (cat?: string | null) => string;
  intensityLabel: (intensity?: string | null) => string;
}

const POS_EN: Record<string, string> = {
  투수: 'Pitcher (P)',
  포수: 'Catcher (C)',
  '1루수': 'First Base (1B)',
  '2루수': 'Second Base (2B)',
  '3루수': 'Third Base (3B)',
  유격수: 'Shortstop (SS)',
  좌익수: 'Left Field (LF)',
  중견수: 'Center Field (CF)',
  우익수: 'Right Field (RF)',
  유틸리티: 'Utility (UT)',
  지명타자: 'Designated Hitter (DH)',
  미지정: 'Unassigned',
  미입력: 'Not set',
  비공개: 'Private',
};

const HAND_EN: Record<string, string> = {
  우투우타: 'R Throw / R Bat',
  우투좌타: 'R Throw / L Bat',
  우투양타: 'R Throw / Switch',
  좌투좌타: 'L Throw / L Bat',
  좌투우타: 'L Throw / R Bat',
  좌투양타: 'L Throw / Switch',
};

const CAT_EN: Record<string, string> = {
  '종합 밸런스': 'Overall Balance',
  '타격 능력 향상': 'Hitting Development',
  '주루 능력 향상': 'Baserunning & Speed',
  '투구 능력 향상': 'Pitching Mechanics',
  '수비 능력 향상': 'Fielding & Defense',
  '기초 체력 향상': 'Strength & Conditioning',
};

const I18nContext = createContext<I18nContextValue>({
  lang: 'ko',
  isEn: false,
  tr: (ko) => ko,
  posLabel: (p) => p || '-',
  handLabel: (h) => h || '-',
  genderLabel: (g) => g || '-',
  categoryLabel: (c) => c || '-',
  intensityLabel: (i) => i || '-',
});

export function I18nProvider({
  language,
  children,
}: {
  language: AppLanguage;
  children: React.ReactNode;
}) {
  const isEn = language === 'en';

  const value: I18nContextValue = {
    lang: language,
    isEn,
    tr: (ko, en) => (isEn ? en : ko),
    posLabel: (pos) => {
      if (!pos) return isEn ? 'Unassigned' : '미지정';
      return isEn ? POS_EN[pos] || pos : pos;
    },
    handLabel: (hand) => {
      if (!hand) return '-';
      return isEn ? HAND_EN[hand] || hand : hand;
    },
    genderLabel: (g) => {
      if (!g) return '-';
      if (!isEn) return g;
      if (g === '남성') return 'Male';
      if (g === '여성') return 'Female';
      return g;
    },
    categoryLabel: (cat) => {
      if (!cat) return '';
      return isEn ? CAT_EN[cat] || cat : cat;
    },
    intensityLabel: (intensity) => {
      if (!intensity) return '-';
      if (isEn) {
        if (intensity === 'low') return 'Low';
        if (intensity === 'medium') return 'Medium';
        if (intensity === 'high') return 'High';
        return intensity;
      }
      if (intensity === 'low') return '낮음';
      if (intensity === 'medium') return '중간';
      if (intensity === 'high') return '높음';
      return intensity;
    },
  };

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
