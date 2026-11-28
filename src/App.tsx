import React, { useEffect, useState } from 'react';
import { apiRequest, getAuthToken, setAuthToken } from './lib/api';
import { AuthViews, OnboardingProfileView } from './components/AuthViews';
import { DashboardHome } from './components/DashboardHome';
import { GameCreateModal } from './components/GameCreateModal';
import { LiveGameView } from './components/LiveGameView';
import { PastGamesView } from './components/PastGamesView';
import { MyStatsView } from './components/MyStatsView';
import { AiTrainingView } from './components/AiTrainingView';
import { RankingView } from './components/RankingView';
import { SettingsTeamsView } from './components/SettingsTeamsView';
import { OwnerSheetsView } from './components/OwnerSheetsView';
import { I18nProvider, useI18n } from './lib/i18n';
import type { AppScreen, Game, PlayerProfile, RankingStatus, User } from './types';
import { BarChart3, History, Home, Play, Settings, Trophy } from 'lucide-react';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [ranking, setRanking] = useState<RankingStatus>({
    user_id: '',
    is_participating: 0,
    total_points: 0,
    annual_points: 0,
    monthly_points: 0,
  });
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [recentGames, setRecentGames] = useState<Game[]>([]);
  const [restoringSession, setRestoringSession] = useState(true);

  const [screen, setScreen] = useState<AppScreen>('home');
  const [activeGameId, setActiveGameId] = useState<string | null>(null);
  const [showCreateGame, setShowCreateGame] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [isOwnerRoute, setIsOwnerRoute] = useState(
    () => typeof window !== 'undefined' && window.location.pathname === '/owner-sheets'
  );

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const refreshMe = async (clearInvalidToken = false) => {
    try {
      const me = await apiRequest<any>('/api/auth/me');
      if (me.token) {
        setAuthToken(me.token);
      }
      setUser(me.user);
      setProfile(me.profile);
      setRanking(me.ranking);
      setNeedsOnboarding(Boolean(me.needsOnboarding));
      setRecentGames(me.recentGames || []);
      if (me.user?.theme === 'dark' || me.user?.theme === 'light') {
        setTheme(me.user.theme);
      }
    } catch {
      if (clearInvalidToken) {
        setAuthToken(null);
      }
    } finally {
      setRestoringSession(false);
    }
  };

  useEffect(() => {
    refreshMe(true);
  }, []);

  const handleLogout = async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setAuthToken(null);
    setUser(null);
    setProfile(null);
    setNeedsOnboarding(false);
    setActiveGameId(null);
    setScreen('home');
  };

  if (isOwnerRoute) {
    return (
      <OwnerSheetsView
        loggedInUserEmail={user?.email || null}
        onExitOwnerView={() => {
          window.history.replaceState({}, '', '/');
          setIsOwnerRoute(false);
        }}
      />
    );
  }

  const activeLanguage = user?.language === 'en' ? 'en' : 'ko';

  if (restoringSession) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-sm text-slate-500">
        로그인 정보를 확인하는 중...
      </div>
    );
  }

  return (
    <I18nProvider language={activeLanguage}>
      {!user ? (
        <AuthViews
          onAuthenticated={async (payload) => {
            setUser(payload.user);
            setProfile(payload.profile);
            setRanking(payload.ranking);
            setNeedsOnboarding(payload.needsOnboarding);
            if (payload.user.theme === 'dark' || payload.user.theme === 'light') {
              setTheme(payload.user.theme);
            }
            await refreshMe();
          }}
        />
      ) : needsOnboarding ? (
        <OnboardingProfileView
          user={user}
          onComplete={(savedProfile) => {
            setProfile(savedProfile);
            setNeedsOnboarding(false);
            setScreen('home');
          }}
        />
      ) : (
        <AppShell
          user={user}
          profile={profile}
          ranking={ranking}
          recentGames={recentGames}
          screen={screen}
          setScreen={setScreen}
          activeGameId={activeGameId}
          setActiveGameId={setActiveGameId}
          showCreateGame={showCreateGame}
          setShowCreateGame={setShowCreateGame}
          theme={theme}
          setTheme={setTheme}
          setUser={setUser}
          setProfile={setProfile}
          setRanking={setRanking}
          refreshMe={refreshMe}
          handleLogout={handleLogout}
          onOpenOwnerConsole={() => {
            window.history.pushState({}, '', '/owner-sheets');
            setIsOwnerRoute(true);
          }}
        />
      )}
    </I18nProvider>
  );
}

function AppShell({
  user,
  profile,
  ranking,
  recentGames,
  screen,
  setScreen,
  activeGameId,
  setActiveGameId,
  showCreateGame,
  setShowCreateGame,
  theme,
  setTheme,
  setUser,
  setProfile,
  setRanking,
  refreshMe,
  handleLogout,
  onOpenOwnerConsole,
}: {
  user: User;
  profile: PlayerProfile | null;
  ranking: RankingStatus;
  recentGames: Game[];
  screen: AppScreen;
  setScreen: (s: AppScreen) => void;
  activeGameId: string | null;
  setActiveGameId: (id: string | null) => void;
  showCreateGame: boolean;
  setShowCreateGame: (v: boolean) => void;
  theme: 'light' | 'dark';
  setTheme: (t: 'light' | 'dark') => void;
  setUser: (u: User) => void;
  setProfile: (p: PlayerProfile) => void;
  setRanking: (r: RankingStatus) => void;
  refreshMe: () => Promise<void>;
  handleLogout: () => void;
  onOpenOwnerConsole: () => void;
}) {
  const { tr } = useI18n();

  const navItems: Array<{ id: AppScreen; label: string; icon: any }> = [
    { id: 'home', label: tr('홈', 'Home'), icon: Home },
    { id: 'past-games', label: tr('이전 경기', 'Games'), icon: History },
    { id: 'my-stats', label: tr('내 스탯', 'Stats'), icon: BarChart3 },
    { id: 'ranking', label: tr('랭킹', 'Ranking'), icon: Trophy },
    { id: 'settings', label: tr('설정', 'Settings'), icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-20 md:pb-8">
      {/* 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setScreen('home')}
            className="inline-flex items-baseline gap-2 font-display tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            <span className="text-lg font-bold">TB</span>
            <span className="hidden sm:inline text-xs font-medium text-slate-500 dark:text-slate-400">
              Training Baseball
            </span>
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {navItems.map((item) => {
              const active = screen === item.id || (item.id === 'my-stats' && screen === 'ai-training');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setScreen(item.id)}
                  className={`whitespace-nowrap shrink-0 py-1 transition-colors ${
                    active
                      ? 'text-emerald-700 dark:text-emerald-400 font-semibold border-b-2 border-emerald-700 dark:border-emerald-400'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setShowCreateGame(true)}
              className="inline-flex items-center gap-1.5 px-4 h-10 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              {tr('경기 시작', 'New Game')}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {screen === 'home' && (
          <DashboardHome
            user={user}
            profile={profile}
            ranking={ranking}
            recentGames={recentGames}
            onNavigate={(s) => setScreen(s)}
            onOpenNewGame={() => setShowCreateGame(true)}
            onOpenGame={(id) => {
              setActiveGameId(id);
              setScreen('live-game');
            }}
          />
        )}

        {screen === 'live-game' && activeGameId && (
          <LiveGameView
            gameId={activeGameId}
            onBack={() => {
              refreshMe();
              setScreen('past-games');
            }}
          />
        )}

        {screen === 'past-games' && (
          <PastGamesView
            onOpenLiveGame={(id) => {
              setActiveGameId(id);
              setScreen('live-game');
            }}
          />
        )}

        {screen === 'my-stats' && (
          <MyStatsView
            user={user}
            profile={profile}
            onOpenAiTraining={() => setScreen('ai-training')}
          />
        )}

        {screen === 'ai-training' && (
          <AiTrainingView
            onPointsUpdated={(nextRanking) => {
              setRanking(nextRanking);
            }}
          />
        )}

        {screen === 'ranking' && (
          <RankingView
            currentUser={user}
            onRankingUpdated={(nextRanking) => setRanking(nextRanking)}
          />
        )}

        {screen === 'settings' && (
          <SettingsTeamsView
            user={user}
            profile={profile}
            theme={theme}
            onToggleTheme={(t) => setTheme(t)}
            onUserUpdated={(u) => setUser(u)}
            onProfileUpdated={(p) => setProfile(p)}
            onLogout={handleLogout}
            onOpenOwnerConsole={onOpenOwnerConsole}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar (<= 15% mobile viewport height) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md pb-safe">
        <div className="grid grid-cols-5 h-16">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = screen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setScreen(item.id)}
                className={`flex flex-col items-center justify-center min-h-[44px] ${
                  active
                    ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] mt-1">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Create Game Modal */}
      {showCreateGame && (
        <GameCreateModal
          currentUser={user}
          currentProfile={profile}
          onClose={() => setShowCreateGame(false)}
          onCreated={(gameId) => {
            setShowCreateGame(false);
            setActiveGameId(gameId);
            setScreen('live-game');
            refreshMe();
          }}
        />
      )}
    </div>
  );
}
