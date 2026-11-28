import { GoogleGenAI, Type } from '@google/genai';

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey === 'YOUR_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs = 25000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Gemini API request timed out')), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function parseJsonSafe(raw: string | undefined): any {
  const cleaned = (raw ?? '{}')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

function hasInjuryKeyword(injury: string, keywords: string[]): boolean {
  const lower = injury.toLowerCase();
  return keywords.some((k) => lower.includes(k));
}

function buildRuleBasedTrainingProgram(input: {
  playerName: string;
  profile: any;
  statsSummary: any;
  recentTrainings: any[];
  focusCategory?: string;
  language?: 'ko' | 'en';
}) {
  const { playerName, profile, statsSummary, recentTrainings, focusCategory, language = 'ko' } = input;
  const isEn = language === 'en';
  const pos = profile?.primary_position || (isEn ? 'Utility' : '유틸리티');
  const injury = String(profile?.injury_history || '없음');
  const hasInjury = injury !== '없음' && injury.trim() !== '' && injury.toLowerCase() !== 'none';
  const shoulderOrElbowIssue = hasInjuryKeyword(injury, ['어깨', '팔꿈치', 'shoulder', 'elbow', '회전근']);
  const kneeOrAnkleIssue = hasInjuryKeyword(injury, ['무릎', '발목', '허리', 'knee', 'ankle', 'back']);

  const category = focusCategory || '종합 밸런스';
  const totalPA = statsSummary?.pa || 0;
  const totalGames = statsSummary?.games_played || 0;
  const avg = Number(statsSummary?.avg || 0);
  const era = Number(statsSummary?.era || 0);

  const lowSampleMsg = isEn
    ? `Sample note: Currently ${totalGames} game(s) and ${totalPA} PA recorded. This tailored baseline plan adapts to your position (${pos}) and profile while building your training history.`
    : `데이터 안내: 현재 누적 ${totalGames}경기(${totalPA}타석) 기준의 맞춤 기본 프로그램입니다. 경기와 훈련 기록이 쌓일수록 더욱 정밀하게 개인화됩니다.`;

  const injuryGuidance = hasInjury
    ? isEn
      ? `Injury precaution (${injury}): High-impact loads near the affected area are replaced with controlled mobility and activation drills. Stop immediately if pain occurs and consult a medical specialist if discomfort persists.`
      : `부상 예방 가이드 (${injury}): 부상 이력 부위에 과부하가 걸리는 고강도 동작을 제외하고 가동성·안정화 위주로 구성했습니다. 통증 발생 시 즉시 중단하고 전문의 상담을 권장합니다.`
    : isEn
    ? 'No major injury history recorded. Complete a 10-minute dynamic warm-up before starting drills.'
    : '등록된 주요 부상 이력이 없습니다. 본 훈련 전 10분간 동적 스트레칭과 가벼운 캐치볼로 충분히 워밍업하세요.';

  const strengths: string[] = [];
  const areasToImprove: string[] = [];

  if (totalGames > 0) {
    if (avg >= 0.3) {
      strengths.push(isEn ? `Solid contact rate (AVG ${avg.toFixed(3)})` : `안정적인 컨택 능력 (타율 ${avg.toFixed(3)})`);
    } else {
      areasToImprove.push(isEn ? 'Plate discipline & consistent barrel contact' : '타석 내 선구안 및 정타 확률 개선');
    }
    if ((statsSummary?.ip_outs || 0) > 0 && era <= 4.0) {
      strengths.push(isEn ? `Competitive pitching command (ERA ${era.toFixed(2)})` : `안정적인 마운드 운영 (ERA ${era.toFixed(2)})`);
    }
  } else {
    strengths.push(isEn ? `Primary position readiness (${pos})` : `주 포지션(${pos}) 맞춤 기초 루틴 시작 단계`);
    areasToImprove.push(isEn ? 'Establish baseline rhythm across warm-up, mechanics, and conditioning' : '기초 밸런스·스윙/송구 메커니즘 루틴 확립');
  }

  if (recentTrainings.length > 0) {
    strengths.push(
      isEn
        ? `Active training streak (${recentTrainings.length} recent session(s))`
        : `꾸준한 훈련 참여 이력 (최근 ${recentTrainings.length}회 완료)`
    );
  } else {
    areasToImprove.push(isEn ? 'Build weekly consistency (start with 2-3 sessions/week)' : '주 2~3회 규칙적인 훈련 루틴 형성');
  }

  const drillsByFocus: Record<string, any[]> = {
    '타격 능력 향상': [
      {
        id: 'bat-1',
        name: isEn ? 'Hip-Shoulder Separation Tee Drill' : '하체 리드 티 배팅 드릴',
        category: isEn ? 'Hitting' : '타격',
        goal: isEn ? 'Generate rotational power from lower half without rushing hands' : '하체 회전 리드와 간결한 배트 스피드 확보',
        method: isEn
          ? 'Set tee at belt height on the outer/middle corner. Pause 1 second at stride landing, then drive through the middle.'
          : '벨트 높이 티에 공을 두고 스트라이드 착지 후 1초 정지한 뒤 하체 회전으로 센터 방향 타구를 보냅니다.',
        setsAndReps: isEn ? '4 sets x 12 swings' : '4세트 x 12스윙',
        durationMinutes: 15,
        intensity: isEn ? 'Medium' : '중간',
        restSeconds: 45,
        expectedEffect: isEn ? 'Improves contact consistency and exit velocity' : '정타율 상승 및 타구 속도 개선',
        caution: isEn ? 'Avoid over-rotating front shoulder' : '앞쪽 어깨가 일찍 열리지 않도록 시선을 공에 고정하세요.',
      },
      {
        id: 'bat-2',
        name: isEn ? 'Two-Strike Compact Contact Toss' : '투스트라이크 컴팩트 토스 배팅',
        category: isEn ? 'Hitting' : '타격',
        goal: isEn ? 'Shorten swing path and reduce strikeouts' : '스윙 궤적 단축 및 삼진율 감소',
        method: isEn
          ? 'Choke up 2cm on the bat during soft front-toss and focus on driving opposite-field line drives.'
          : '배트를 2cm 짧게 잡고 프론트 토스 공을 끝까지 보며 밀어치는 라인드라이브 타구를 만듭니다.',
        setsAndReps: isEn ? '3 sets x 15 swings' : '3세트 x 15스윙',
        durationMinutes: 12,
        intensity: isEn ? 'Medium' : '중간',
        restSeconds: 45,
        expectedEffect: isEn ? 'Better bat-to-ball control with two strikes' : '불리한 볼카운트 대처 능력 향상',
        caution: isEn ? 'Keep wrists relaxed before launch' : '손목에 과도한 힘을 주지 말고 부드럽게 출발하세요.',
      },
      {
        id: 'bat-3',
        name: isEn ? 'Med-Ball Rotational Slam / Core Twist' : '코어 회전 밸런스 트위스트',
        category: isEn ? 'Core Power' : '기초체력',
        goal: isEn ? 'Build trunk rotational stability for swing deceleration' : '스윙 시 몸통 회전력과 중심 축 안정화',
        method: isEn
          ? 'In athletic stance, rotate torso smoothly from back hip to front side with controlled deceleration.'
          : '기마자세에서 뒷다리로 지면을 누르며 몸통을 좌우로 빠르게 회전한 뒤 1초 정지합니다.',
        setsAndReps: isEn ? '3 sets x 10 reps/side' : '3세트 x 좌우 각 10회',
        durationMinutes: 10,
        intensity: isEn ? 'Low-Medium' : '중간',
        restSeconds: 40,
        expectedEffect: isEn ? 'Protects lower back and stabilizes swing plane' : '허리 부담 감소 및 일관된 스윙 면 유지',
        caution: kneeOrAnkleIssue
          ? isEn
            ? 'Keep knee flexion shallow to protect joints'
            : '무릎·허리 부담을 줄이기 위해 가동 범위의 70% 수준으로 실시하세요.'
          : isEn
          ? 'Maintain neutral spine'
          : '허리가 과도하게 꺾이지 않도록 복압을 유지하세요.',
      },
      {
        id: 'bat-4',
        name: isEn ? 'Pitch Recognition & Load Timing' : '투구 타이밍 로드 체크 루틴',
        category: isEn ? 'Approach' : '선구안',
        goal: isEn ? 'Synchronize weight shift with pitcher release' : '투수 릴리스 포인트에 맞춘 테이크백 타이밍 습득',
        method: isEn
          ? 'Track practice pitches or video clips while executing dry load-and-stride without swinging on balls.'
          : '연습 투구(또는 영상)에 맞춰 스윙 없이 로드-스트라이드 동작만 반복하며 볼/스트라이크를 구분합니다.',
        setsAndReps: isEn ? '3 sets x 10 pitches' : '3세트 x 10구',
        durationMinutes: 8,
        intensity: isEn ? 'Low' : '낮음',
        restSeconds: 30,
        expectedEffect: isEn ? 'Reduces chasing pitches outside the zone' : '유인구 대처 및 출루율 향상',
        caution: isEn ? 'Stay balanced over your center of gravity' : '상체가 앞으로 쏠리지 않도록 뒷축 균형을 유지하세요.',
      },
    ],
    '투구 능력 향상': [
      {
        id: 'pit-1',
        name: shoulderOrElbowIssue
          ? isEn
            ? 'Scapular Stability & Band External Rotation'
            : '견갑골 안정화 및 밴드 외회전 보강'
          : isEn
          ? 'J-Band Arm Care & Scapular Activation'
          : '어깨·팔꿈치 튜빙 밴드 워밍업',
        category: isEn ? 'Arm Care' : '투구',
        goal: isEn ? 'Protect rotator cuff and prepare throwing shoulder' : '회전근개 강화 및 투구 전 관절 안정화',
        method: isEn
          ? 'Perform light resistance band internal/external rotations and Y-T-W raises slowly.'
          : '가벼운 저항 밴드로 내회전·외회전 및 Y-T-W 동작을 천천히 통제하며 실시합니다.',
        setsAndReps: isEn ? '2 sets x 15 reps' : '2세트 x 15회',
        durationMinutes: 10,
        intensity: isEn ? 'Low' : '낮음',
        restSeconds: 30,
        expectedEffect: isEn ? 'Improves arm durability and reduces soreness' : '투구 후 피로 감소 및 부상 예방',
        caution: isEn ? 'Use light tension only; zero sharp pain allowed' : '무리한 장력 대신 가벼운 밴드를 사용하고 통증 시 즉시 중단하세요.',
      },
      {
        id: 'pit-2',
        name: isEn ? 'Balance Point & Towel Mechanics Drill' : '밸런스 포인트 & 타월 릴리스 드릴',
        category: isEn ? 'Mechanics' : '투구',
        goal: isEn ? 'Align stride direction toward home plate' : '일정한 릴리스 포인트와 스트라이드 방향 교정',
        method: isEn
          ? 'Hold a small towel, lift lead leg for 1-second balance check, stride straight toward target, and finish cleanly.'
          : '수건을 잡고 다리를 들어 1초 균형을 잡은 뒤 타겟 직선 방향으로 스트라이드하며 피니시 자세를 점검합니다.',
        setsAndReps: isEn ? '3 sets x 10 reps' : '3세트 x 10회',
        durationMinutes: 12,
        intensity: isEn ? 'Low-Medium' : '낮음',
        restSeconds: 40,
        expectedEffect: isEn ? 'Improves strike-throwing repeatability' : '제구력 안정 및 투구 폼 일관성 확보',
        caution: isEn ? 'Keep head level throughout stride' : '머리가 좌우로 흔들리지 않게 시선을 포수 미트에 고정하세요.',
      },
      {
        id: 'pit-3',
        name: shoulderOrElbowIssue
          ? isEn
            ? 'Low-Effort Flat-Ground Command Throws'
            : '평지 70% 강도 컨트롤 캐치볼'
          : isEn
          ? '20-Pitch Bullpen Quadrant Command'
          : '20구 존 분할 불펜 제구 훈련',
        category: isEn ? 'Command' : '투구',
        goal: isEn ? 'Locate fastball/changeup cleanly to inner and outer halves' : '스트라이크존 좌우 코너 제구 및 볼넷 감소',
        method: isEn
          ? 'Alternate throws to glove-side low and arm-side low targets at 75-80% effort without overthrowing.'
          : '전력 투구(100%) 대신 75~80% 강도로 몸쪽·바깥쪽 낮은 코스를 번갈아 겨냥해 투구합니다.',
        setsAndReps: isEn ? '2 sets x 10 pitches' : '2세트 x 10구',
        durationMinutes: 15,
        intensity: shoulderOrElbowIssue ? (isEn ? 'Low' : '낮음') : isEn ? 'Medium' : '중간',
        restSeconds: 60,
        expectedEffect: isEn ? 'Lowers walk rate (BB/9) and pitch count per inning' : '볼넷 억제 및 이닝당 투구수 절감',
        caution: isEn ? 'Stop before arm fatigue alters mechanics' : '팔에 피로감이 느껴지면 즉시 투구를 종료하고 쿨다운하세요.',
      },
      {
        id: 'pit-4',
        name: isEn ? 'Single-Leg Glute Bridge & Hip Hinge' : '원레그 힙 브릿지 하체 보강',
        category: isEn ? 'Lower Body' : '기초체력',
        goal: isEn ? 'Strengthen drive leg stability for mound push-off' : '투구 시 지면 반력 및 하체 지지력 강화',
        method: isEn
          ? 'Lie supine, lift hips using one heel while keeping pelvis level.'
          : '등을 대고 누워 한쪽 발뒤꿈치로 지면을 밀어 골반이 기울지 않게 엉덩이를 들어올립니다.',
        setsAndReps: isEn ? '3 sets x 10 reps/leg' : '3세트 x 각 다리 10회',
        durationMinutes: 10,
        intensity: isEn ? 'Medium' : '중간',
        restSeconds: 40,
        expectedEffect: isEn ? 'Supports velocity transfer without overusing shoulder' : '어깨 의존도를 줄이고 하체 힘 전달 향상',
        caution: isEn ? 'Avoid arching lower back' : '허리를 과하게 젖히지 말고 둔근 힘으로 들어올리세요.',
      },
    ],
    '수비 능력 향상': [
      {
        id: 'fld-1',
        name: isEn ? 'Glove Presentation & Triangle Ready Drill' : '글러브 포구 삼각형 기본기 드릴',
        category: isEn ? 'Fielding' : '수비',
        goal: isEn ? 'Receive grounders out in front with soft hands' : '몸 앞 포구 위치 고정 및 알까기/실책 방지',
        method: isEn
          ? 'From knees or athletic stance, catch short-hop rolled balls out in front of the eyes.'
          : '낮은 자세에서 파트너가 굴려주는 공을 양발과 글러브가 만드는 정삼각형 앞쪽에서 부드럽게 포구합니다.',
        setsAndReps: isEn ? '3 sets x 15 reps' : '3세트 x 15회',
        durationMinutes: 12,
        intensity: isEn ? 'Low-Medium' : '낮음',
        restSeconds: 30,
        expectedEffect: isEn ? 'Reduces fielding errors and improves transfer speed' : '포구 실책 감소 및 송구 연결 속도 향상',
        caution: isEn ? 'Keep chest over toes and chin down' : '고개를 일찍 들지 말고 끝까지 공을 글러브 안으로 확인하세요.',
      },
      {
        id: 'fld-2',
        name: isEn ? 'Footwork & Quick Transfer Shuffle' : '스텝-글러브 트랜스퍼 풋워크',
        category: isEn ? 'Footwork' : '수비',
        goal: isEn ? 'Align shoulders toward target immediately after fielding' : '포구 후 송구 방향 스텝 정렬 및 송구 정확도 향상',
        method: isEn
          ? 'Field rolled grounder, replace feet cleanly toward 1B target, and simulate compact throw.'
          : '땅볼 포구 직후 오른발-왼발 스텝을 1루 방향으로 빠르게 맞추며 간결하게 송구 동작으로 연결합니다.',
        setsAndReps: isEn ? '3 sets x 12 reps' : '3세트 x 12회',
        durationMinutes: 12,
        intensity: isEn ? 'Medium' : '중간',
        restSeconds: 40,
        expectedEffect: isEn ? 'Cuts down throwing errors on routine plays' : '송구 실책 예방 및 병살 플레이 완성도 향상',
        caution: isEn ? 'Move through the ball rather than backing up' : '공을 기다리지 말고 리듬을 타며 앞으로 들어가세요.',
      },
      {
        id: 'fld-3',
        name: isEn ? 'Drop-Step & Fly Ball Tracking' : '드롭스텝 외야·내야 뜬공 추적',
        category: isEn ? 'Tracking' : '수비',
        goal: isEn ? 'Improve first-step reaction on balls hit overhead' : '타구 판단 속도 향상 및 뜬공 포구 안정화',
        method: isEn
          ? 'Start facing coach, react to left/right cue with an open hip drop-step, and sprint 10m to catch.'
          : '코치/파트너의 좌우 신호에 맞춰 골반을 여는 드롭스텝 후 10m 이동하며 안정적으로 포구합니다.',
        setsAndReps: isEn ? '3 sets x 8 reps' : '3세트 x 8회',
        durationMinutes: 12,
        intensity: isEn ? 'Medium' : '중간',
        restSeconds: 45,
        expectedEffect: isEn ? 'Faster jump and cleaner angles on fly balls' : '첫발 스타트 개선 및 낙구 지점 포착 능력 향상',
        caution: kneeOrAnkleIssue
          ? isEn
            ? 'Control deceleration smoothly to protect knees/ankles'
            : '착지 및 감속 시 무릎·발목에 급격한 비틀림이 없도록 주의하세요.'
          : isEn
          ? 'Run on balls of feet to keep eyes steady'
          : '뒤꿈치가 쿵쿵 닿지 않게 뛰어야 시야가 흔들리지 않습니다.',
      },
      {
        id: 'fld-4',
        name: isEn ? 'Lateral Agility Cone Shuffles' : '사이드 스텝 민첩성 콘 셔플',
        category: isEn ? 'Agility' : '기초체력',
        goal: isEn ? 'Expand lateral defensive range' : '좌우 수비 범위 확대 및 민첩성 강화',
        method: isEn
          ? 'Shuffle laterally between two cones 4m apart staying low without crossing feet.'
          : '4m 간격 콘 사이를 낮은 기마자세로 발이 꼬이지 않게 빠르게 좌우 이동합니다.',
        setsAndReps: isEn ? '4 sets x 20 sec' : '4세트 x 20초',
        durationMinutes: 9,
        intensity: isEn ? 'Medium' : '중간',
        restSeconds: 40,
        expectedEffect: isEn ? 'Quicker lateral reach on sharp grounders' : '강한 땅볼 타구에 대한 좌우 반응 속도 개선',
        caution: isEn ? 'Keep hips low without bouncing up' : '무게중심이 위아래로 들썩이지 않게 유지하세요.',
      },
    ],
    '주루 능력 향상': [
      {
        id: 'run-1',
        name: isEn ? 'First-Step Base Steal / Lead-Off Start' : '리드오프 & 첫발 스타트 가속 드릴',
        category: isEn ? 'Baserunning' : '주루',
        goal: isEn ? 'Explosive crossover step toward next base' : '도루 및 진루 시 폭발적인 첫발 크로스오버 스텝 습득',
        method: isEn
          ? 'Take a secondary lead, react on cue with an aggressive left-foot crossover, and sprint 15m.'
          : '리드 자세에서 신호에 맞춰 앞발을 강하게 꺾어 크로스오버 스텝으로 15m 전력 질주합니다.',
        setsAndReps: isEn ? '4 sets x 4 starts' : '4세트 x 4회 출발',
        durationMinutes: 12,
        intensity: kneeOrAnkleIssue ? (isEn ? 'Low-Medium' : '중간') : isEn ? 'High' : '높음',
        restSeconds: 60,
        expectedEffect: isEn ? 'Faster 1B-to-2B jump and steal success rate' : '1루→2루 도달 시간 단축 및 도루 성공률 향상',
        caution: isEn ? 'Warm up hamstrings and calves thoroughly first' : '햄스트링과 종아리 스트레칭을 충분히 한 후 실시하세요.',
      },
      {
        id: 'run-2',
        name: isEn ? 'Banana Turn Rounding Base Drill' : '베이스 라운딩(바나나 커브) 주루',
        category: isEn ? 'Baserunning' : '주루',
        goal: isEn ? 'Maintain speed when rounding 1st or 2nd base' : '1·2루 턴 시 감속을 최소화하는 최적의 주루 라인 학습',
        method: isEn
          ? 'Curve slightly outside the baseline 3m before the bag, tag the inside corner with lead foot, and drive straight.'
          : '베이스 3m 전부터 살짝 바깥으로 돌아 들어가 안쪽 모서리를 밟고 다음 베이스로 직선 가속합니다.',
        setsAndReps: isEn ? '3 sets x 4 runs' : '3세트 x 4회',
        durationMinutes: 12,
        intensity: isEn ? 'Medium' : '중간',
        restSeconds: 50,
        expectedEffect: isEn ? 'Turns singles into doubles and maximizes extra bases' : '단타 시 2루 진루 판단 및 추가 진루 확률 증가',
        caution: isEn ? 'Watch base coach signal while rounding' : '베이스 밟는 위치에 시선이 묶이지 않게 코치 사인을 확인하세요.',
      },
      {
        id: 'run-3',
        name: isEn ? 'A-Skip & High-Knee Acceleration Form' : 'A-스킵 주루 폼 교정 워밍업',
        category: isEn ? 'Speed Form' : '기초체력',
        goal: isEn ? 'Improve stride rhythm and knee drive efficiency' : '효율적인 팔 치기와 무릎 리프트 리듬 교정',
        method: isEn
          ? 'Perform 20m rhythmic A-skips focusing on sharp arm swing and dorsiflexed ankle.'
          : '20m 구간에서 팔을 90도로 힘차게 흔들며 무릎을 리듬감 있게 끌어올리는 스킵을 수행합니다.',
        setsAndReps: isEn ? '3 sets x 20m' : '3세트 x 20m',
        durationMinutes: 10,
        intensity: isEn ? 'Low-Medium' : '낮음',
        restSeconds: 30,
        expectedEffect: isEn ? 'Cleaner sprinting mechanics with less fatigue' : '후반 이닝 체력 저하 방지 및 주루 안정성 강화',
        caution: isEn ? 'Stay upright without leaning back' : '상체가 뒤로 젖혀지지 않게 코어에 힘을 주세요.',
      },
      {
        id: 'run-4',
        name: isEn ? 'Tag-Up & Secondary Lead Read Drill' : '태그업 및 세컨더리 리드 판단 훈련',
        category: isEn ? 'Base IQ' : '주루',
        goal: isEn ? 'Eliminate baserunning outs on fly balls and grounders' : '뜬공·땅볼 상황별 안전 진루 및 주루사 방지',
        method: isEn
          ? 'Simulate 2-out vs <2-out reads on fly balls and practice quick half-way / tag-up retreats.'
          : '아웃카운트(무사/1사 vs 2사)와 타구 탄도에 따른 하프웨이 리드 및 귀루 판단을 반복 연습합니다.',
        setsAndReps: isEn ? '3 sets x 6 scenarios' : '3세트 x 6상황',
        durationMinutes: 10,
        intensity: isEn ? 'Low' : '낮음',
        restSeconds: 30,
        expectedEffect: isEn ? 'Smarter situational baserunning decisions' : '상황 판단 미스로 인한 주루사(OBR) 감소',
        caution: isEn ? 'Confirm outs before every pitch' : '매 타구 전 아웃카운트를 소리 내어 먼저 확인하는 습관을 들이세요.',
      },
    ],
  };

  const defaultBalancedDrills = [
    drillsByFocus['타격 능력 향상'][0],
    drillsByFocus['수비 능력 향상'][0],
    drillsByFocus['주루 능력 향상'][1],
    shoulderOrElbowIssue ? drillsByFocus['투구 능력 향상'][0] : drillsByFocus['타격 능력 향상'][2],
    {
      id: 'cond-1',
      name: isEn ? 'Baseball Conditioning & Plank Circuit' : '사회인 야구 전신 코어·체력 서킷',
      category: isEn ? 'Conditioning' : '기초체력',
      goal: isEn ? 'Sustain focus and power through late innings' : '경기 후반 집중력 유지 및 기본 체력 향상',
      method: isEn
        ? 'Alternate 30s front plank, 30s bodyweight squats (or glute bridges), and 30s rest.'
        : '플랭크 30초, 맨몸 스쿼트(또는 힙 브릿지) 30초, 휴식 30초를 순환 수행합니다.',
      setsAndReps: isEn ? '3 rounds' : '3라운드',
      durationMinutes: 10,
      intensity: isEn ? 'Medium' : '중간',
      restSeconds: 45,
      expectedEffect: isEn ? 'Reduces late-game fatigue errors' : '경기 후반 피로 누적에 의한 실책 및 집중력 저하 완화',
      caution: kneeOrAnkleIssue
        ? isEn
          ? 'Substitute shallow squats or bridges if knee feels tight'
          : '무릎 불편 시 스쿼트 깊이를 얕게 하거나 힙 브릿지로 대체하세요.'
        : isEn
        ? 'Keep breathing steady throughout holds'
        : '플랭크 중 호흡을 참지 말고 일정하게 유지하세요.',
    },
  ];

  const selectedExercises = drillsByFocus[category] || defaultBalancedDrills;

  return {
    title: isEn
      ? `${playerName} Personalized ${CAT_EN_LOCAL[category] || category} Plan (${pos})`
      : `${playerName} 선수 맞춤형 ${category} 프로그램 (${pos})`,
    targetCategory: category,
    reliabilityNote: lowSampleMsg,
    analysisSummary: {
      strengths,
      areasToImprove,
      physicalAndInjuryGuidance: injuryGuidance,
      recommendedWeeklyFrequency: isEn
        ? '2–3 sessions per week (35–50 min/session)'
        : '주 2~3회 (1회 35~50분 권장)',
    },
    exercises: selectedExercises,
  };
}

const CAT_EN_LOCAL: Record<string, string> = {
  '종합 밸런스': 'Overall Balance',
  '타격 능력 향상': 'Hitting',
  '주루 능력 향상': 'Baserunning',
  '투구 능력 향상': 'Pitching',
  '수비 능력 향상': 'Fielding',
  '기초 체력 향상': 'Conditioning',
};

export function buildGrowthSeries(trainingRecords: any[], statsByYear: any[], language: 'ko' | 'en' = 'ko') {
  const isEn = language === 'en';
  // Chronological order (oldest first)
  const orderedTrainings = [...trainingRecords].sort((a, b) => {
    const da = String(a.training_date || a.created_at || '');
    const db = String(b.training_date || b.created_at || '');
    return da.localeCompare(db);
  });

  // Always start at 0 baseline ("현재(시작): 0")
  const baselineLabel = orderedTrainings.length === 0
    ? (isEn ? 'Current (0)' : '현재 (0)')
    : (isEn ? 'Start (0)' : '시작 (0)');

  let cumulativeScore = 0;
  let cumulativeMinutes = 0;

  const cumulativeGrowthSeries: Array<{ label: string; value: number; sublabel?: string }> = [
    {
      label: baselineLabel,
      value: 0,
      sublabel: isEn ? 'Baseline before training logs' : '훈련 시작 기준점 (0)',
    },
  ];

  const sessionEffortSeries: Array<{ label: string; value: number; sublabel?: string }> = [
    {
      label: baselineLabel,
      value: 0,
      sublabel: isEn ? '0 min' : '0분',
    },
  ];

  orderedTrainings.forEach((rec, idx) => {
    const pts = Number(rec.points_awarded || 0);
    const dur = Number(rec.duration_minutes || 0);
    const cond = Number(rec.condition_rating || 3);
    // Growth score uses awarded points if positive, otherwise derives session effort score so even extra daily logs show progress
    const sessionScore = pts > 0 ? pts : Math.max(10, Math.round(dur * 0.4 + cond * 2));
    cumulativeScore += sessionScore;
    cumulativeMinutes += dur;

    const dateLabel = String(rec.training_date || rec.created_at || '').slice(5, 10) || `#${idx + 1}`;
    cumulativeGrowthSeries.push({
      label: `${dateLabel} (#${idx + 1})`,
      value: cumulativeScore,
      sublabel: `${rec.training_type || ''} · +${sessionScore}`,
    });
    sessionEffortSeries.push({
      label: dateLabel,
      value: dur,
      sublabel: `${isEn ? 'Total' : '누적'} ${cumulativeMinutes}${isEn ? 'm' : '분'}`,
    });
  });

  const latestSeason = statsByYear.length > 0 ? statsByYear[statsByYear.length - 1] : null;

  return {
    totalSessions: orderedTrainings.length,
    currentGrowthScore: cumulativeScore,
    totalMinutes: cumulativeMinutes,
    latestAvg: latestSeason?.avg ?? 0,
    cumulativeGrowthSeries,
    sessionEffortSeries,
  };
}

function buildDataDrivenGrowthAnalysis(input: {
  playerName: string;
  statsByYear: any[];
  trainingRecords: any[];
  language?: 'ko' | 'en';
}) {
  const { playerName, statsByYear, trainingRecords, language = 'ko' } = input;
  const isEn = language === 'en';
  const growthSeries = buildGrowthSeries(trainingRecords, statsByYear, language);

  if (trainingRecords.length === 0 && statsByYear.length === 0) {
    return {
      headline: isEn
        ? `${playerName}'s Growth Baseline (Current: 0)`
        : `${playerName} 선수 성장 기준선 리포트 (현재: 0)`,
      dataConfidence: isEn
        ? 'Baseline initialized at 0 (No training/game logs yet)'
        : '기준점 0 설정 완료 (아직 훈련·경기 기록 없음)',
      observedChanges: [
        isEn
          ? 'Current training growth index is initialized at 0.'
          : '현재 훈련 성장 지수는 시작 기준점 0으로 설정되어 있습니다.',
        isEn
          ? 'No completed training sessions or official games have been logged yet.'
          : '아직 완료된 훈련 기록과 공식 경기 기록이 없습니다.',
      ],
      estimatedInsights: [
        isEn
          ? 'Once you generate a program and complete your first workout, the growth chart will track your progress upward from 0.'
          : '맞춤형 프로그램을 생성해 첫 훈련을 완료하면 0부터 시작하는 성장 곡선 변화를 그래프로 바로 확인할 수 있습니다.',
      ],
      nextFocusRecommendations: [
        isEn
          ? 'Click "Generate Program" and complete your first 30-45 minute session to record your first growth point.'
          : '위에서 맞춤형 프로그램을 생성한 뒤 "훈련 시작하기"로 첫 훈련을 완료해 성장 데이터를 기록해 보세요.',
        isEn
          ? 'Log at least 2–3 workouts per week so trends in training volume and condition become visible.'
          : '주 2~3회 훈련과 경기 기록을 함께 남기면 변화 추이가 더욱 뚜렷해집니다.',
      ],
      growthSeries,
    };
  }

  const totalDur = trainingRecords.reduce((acc, r) => acc + Number(r.duration_minutes || 0), 0);
  const avgCond =
    trainingRecords.length > 0
      ? (trainingRecords.reduce((acc, r) => acc + Number(r.condition_rating || 3), 0) / trainingRecords.length).toFixed(1)
      : '0';

  const latestSeason = statsByYear.length > 0 ? statsByYear[statsByYear.length - 1] : null;
  const observedChanges: string[] = [];

  if (trainingRecords.length > 0) {
    observedChanges.push(
      isEn
        ? `Cumulative growth score progressed from 0 to ${growthSeries.currentGrowthScore} across ${trainingRecords.length} session(s) (${totalDur} total min).`
        : `누적 훈련 성장 지수가 기준점 0에서 시작해 ${trainingRecords.length}회 훈련(총 ${totalDur}분)을 거쳐 ${growthSeries.currentGrowthScore}까지 상승했습니다.`
    );
    observedChanges.push(
      isEn
        ? `Average post-workout condition rating: ${avgCond} / 5.0.`
        : `훈련 후 평균 컨디션 점수: ${avgCond} / 5.0점`
    );
  } else {
    observedChanges.push(
      isEn ? 'Training growth index remains at 0 (no workouts logged yet).' : '훈련 성장 지수는 현재 0입니다 (완료된 훈련 기록 없음).'
    );
  }

  if (latestSeason) {
    observedChanges.push(
      isEn
        ? `${latestSeason.season_year} season record: ${latestSeason.games_played} GP, AVG ${Number(latestSeason.avg || 0).toFixed(3)}, OPS ${Number(latestSeason.ops || 0).toFixed(3)}.`
        : `${latestSeason.season_year}시즌 경기 기록: ${latestSeason.games_played}경기, 타율 ${Number(latestSeason.avg || 0).toFixed(3)}, OPS ${Number(latestSeason.ops || 0).toFixed(3)}`
    );
  }

  return {
    headline: isEn
      ? `${playerName}'s Training & Performance Growth Summary`
      : `${playerName} 선수 훈련 및 경기력 성장 분석`,
    dataConfidence: isEn
      ? `Based on ${trainingRecords.length} training log(s) and ${statsByYear.length} season record(s)`
      : `훈련 기록 ${trainingRecords.length}건 · 시즌 스탯 ${statsByYear.length}건 기반 분석`,
    observedChanges,
    estimatedInsights: [
      isEn
        ? 'Consistent session completion increases cumulative conditioning readiness, though game outcomes depend on multiple on-field factors.'
        : '훈련 횟수와 누적 시간이 증가할수록 경기 후반 체력과 기본기 유지에 긍정적인 흐름을 기대할 수 있습니다 (실제 경기 결과는 상대·상황 등 복합 요인 작용).',
    ],
    nextFocusRecommendations: [
      isEn
        ? 'Maintain steady weekly training volume and compare your next 3 sessions on the chart.'
        : '현재 페이스를 유지하며 다음 3회 훈련을 추가로 기록해 성장 그래프 기울기를 확인해 보세요.',
    ],
    growthSeries,
  };
}

export async function generatePersonalizedTrainingProgram(input: {
  playerName: string;
  profile: any;
  statsSummary: any;
  recentTrainings: any[];
  focusCategory?: string;
  language?: 'ko' | 'en';
}) {
  const ai = getAiClient();
  const language = input.language === 'en' ? 'en' : 'ko';

  if (!ai) {
    return buildRuleBasedTrainingProgram({ ...input, language });
  }

  try {
    const { playerName, profile, statsSummary, recentTrainings, focusCategory } = input;
    const totalPA = statsSummary?.pa || 0;
    const totalGames = statsSummary?.games_played || 0;
    const lowSampleSize = totalPA < 10 || totalGames < 2;
    const outLang = language === 'en' ? 'English' : 'Korean';

    const prompt = `
You are a baseball strength, conditioning, and skill coach.
Create a personalized baseball training program in JSON based on the player's actual data. Write ALL text values in ${outLang}.

[Player Info]
- Name: ${playerName}
- Primary Position: ${profile?.primary_position || 'Unassigned'}
- Height/Weight: ${profile?.height_cm || 0}cm / ${profile?.weight_kg || 0}kg
- Birth Year/Gender: ${profile?.birth_year || 0} / ${profile?.gender || 'Unspecified'}
- Throw/Bat: ${profile?.throw_bat_hand || 'Unspecified'}
- Experience: ${profile?.baseball_experience || 'Amateur'}
- Injury History: ${profile?.injury_history || 'None'}
- Preferred Style: ${profile?.preferred_training_style || 'Balanced'}
- Availability: ${profile?.available_days || 'Weekends'} / ${profile?.available_time || '1 hour'}
- Goal: ${profile?.current_goal || 'Improve performance'}
- Focus Area: ${focusCategory || 'Overall Balance'}

[Stats Summary]
- Games: ${totalGames}, PA: ${totalPA}
- AVG: ${statsSummary?.avg ?? 0}, OBP: ${statsSummary?.obp ?? 0}, SLG: ${statsSummary?.slg ?? 0}, OPS: ${statsSummary?.ops ?? 0}
- H: ${statsSummary?.h ?? 0}, BB: ${statsSummary?.bb ?? 0}, SO: ${statsSummary?.so ?? 0}, SB: ${statsSummary?.sb ?? 0}
- IP Outs: ${statsSummary?.ip_outs ?? 0}, ERA: ${statsSummary?.era ?? 0}, WHIP: ${statsSummary?.whip ?? 0}
- Errors: ${statsSummary?.e ?? 0}, FPCT: ${statsSummary?.fpct ?? 0}

[Recent Trainings (up to 5)]
${recentTrainings.length > 0 ? recentTrainings.map((t) => `- ${t.training_date}: ${t.training_type} (${t.intensity}, ${t.duration_minutes}m, condition ${t.condition_rating}/5)`).join('\n') : 'No training records yet.'}

[Rules]
1. Sample size reliability (${lowSampleSize ? 'low sample' : 'sufficient'}): note sample size honestly in reliabilityNote.
2. Respect injury history safely.
3. Provide 4-6 concrete drills suited to position & focus area.
4. All text values MUST be written in ${outLang}.
`;

    const response = await withTimeout(
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
        systemInstruction:
          `You are a careful, evidence-based baseball performance coach. Output strictly valid JSON matching the schema in ${outLang}. Never invent stats that were not provided.`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            targetCategory: { type: Type.STRING },
            reliabilityNote: { type: Type.STRING },
            analysisSummary: {
              type: Type.OBJECT,
              properties: {
                strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
                areasToImprove: { type: Type.ARRAY, items: { type: Type.STRING } },
                physicalAndInjuryGuidance: { type: Type.STRING },
                recommendedWeeklyFrequency: { type: Type.STRING },
              },
              required: ['strengths', 'areasToImprove', 'physicalAndInjuryGuidance', 'recommendedWeeklyFrequency'],
            },
            exercises: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  name: { type: Type.STRING },
                  category: { type: Type.STRING },
                  goal: { type: Type.STRING },
                  method: { type: Type.STRING },
                  setsAndReps: { type: Type.STRING },
                  durationMinutes: { type: Type.INTEGER },
                  intensity: { type: Type.STRING },
                  restSeconds: { type: Type.INTEGER },
                  expectedEffect: { type: Type.STRING },
                  caution: { type: Type.STRING },
                },
                required: [
                  'id',
                  'name',
                  'category',
                  'goal',
                  'method',
                  'setsAndReps',
                  'durationMinutes',
                  'intensity',
                  'restSeconds',
                  'expectedEffect',
                  'caution',
                ],
              },
            },
          },
          required: ['title', 'targetCategory', 'reliabilityNote', 'analysisSummary', 'exercises'],
        },
        },
      })
    );

    const parsed = parseJsonSafe(response.text);
    if (!parsed || !Array.isArray(parsed.exercises) || parsed.exercises.length === 0) {
      return buildRuleBasedTrainingProgram({ ...input, language });
    }
    return parsed;
  } catch (err) {
    console.warn('Falling back to rule-based training generator:', (err as Error).message);
    return buildRuleBasedTrainingProgram({ ...input, language });
  }
}

export async function generateGrowthAnalysis(input: {
  playerName: string;
  statsByYear: any[];
  trainingRecords: any[];
  language?: 'ko' | 'en';
}) {
  const language = input.language === 'en' ? 'en' : 'ko';
  const growthSeries = buildGrowthSeries(input.trainingRecords, input.statsByYear, language);
  const ai = getAiClient();

  if (!ai) {
    return buildDataDrivenGrowthAnalysis({ ...input, language });
  }

  try {
    const { playerName, statsByYear, trainingRecords } = input;
    const outLang = language === 'en' ? 'English' : 'Korean';

    const prompt = `
You are a baseball data analyst.
Analyze player (${playerName})'s season stats and training logs. Write ALL text in ${outLang}.
Notice: If training logs are empty, state clearly that the baseline starts at 0 and future logs will track growth from 0.

[Stats by Year]
${JSON.stringify(statsByYear, null, 2)}

[Training Records]
${JSON.stringify(trainingRecords.slice(0, 15), null, 2)}

[Growth Baseline & Series]
${JSON.stringify(growthSeries, null, 2)}

[Rules]
1. Never claim deterministic causation between workouts and game outcomes.
2. Separate observed numerical changes ('observedChanges') from coaching estimates ('estimatedInsights').
3. Be honest if data is sparse or starts at 0.
4. Write all strings in ${outLang}.
`;

    const response = await withTimeout(
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: { type: Type.STRING },
            dataConfidence: { type: Type.STRING },
            observedChanges: { type: Type.ARRAY, items: { type: Type.STRING } },
            estimatedInsights: { type: Type.ARRAY, items: { type: Type.STRING } },
            nextFocusRecommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['headline', 'dataConfidence', 'observedChanges', 'estimatedInsights', 'nextFocusRecommendations'],
        },
        },
      })
    );

    const parsed = parseJsonSafe(response.text);
    return {
      ...parsed,
      growthSeries,
    };
  } catch (err) {
    console.warn('Falling back to data-driven growth analysis:', (err as Error).message);
    return buildDataDrivenGrowthAnalysis({ ...input, language });
  }
}
