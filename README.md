# TB (Training Baseball) — 사회인 야구 스탯 계산 & AI 훈련 앱

KBO 공식 야구 규칙 기반의 실시간 경기 기록, 개인 시즌 스탯·성장 시각화, Gemini AI 맞춤형 훈련 코칭, 팀 권한 관리, 관리자 전용 Google Sheets 연동을 제공하는 풀스택 웹 애플리케이션입니다.

---

## 1. 기술 스택

- **Frontend**: React 19, Vite 8, TypeScript, Tailwind CSS v4, Lucide React, Motion
- **Backend**: Node.js (>= 22.14), Express 4 (`server.ts`)
- **Database**: SQLite (`better-sqlite3`, WAL 모드)
- **AI**: Google Gemini API (`@google/genai`, 서버 측 전용 호출)
- **Authentication**: HMAC-SHA256 세션 서명 (`HttpOnly` 쿠키 + `Authorization: Bearer` 인메모리 토큰) + `scrypt` 비밀번호 해싱
- **Google Sheets (관리자 전용)**: Firebase Auth Google OAuth 팝업 + Google Sheets API v4 (`https://www.googleapis.com/auth/spreadsheets`)

---

## 2. 프로젝트 폴더 구조

```text
.
├── .github/workflows/ci.yml     # GitHub Push/PR 시 자동 타입 검사 및 빌드 검증
├── .env.example                 # 환경변수 템플릿 (실제 키 미포함)
├── .gitignore                   # .env, firebase-applet-config.json, data/, *.sqlite, .session_secret, dist/ 제외
├── .dockerignore                # Docker 빌드 제외 목록
├── Dockerfile                   # Cloud Run / Railway / Fly.io 컨테이너 배포용
├── render.yaml                  # Render 웹 서비스 + SQLite 영구 디스크 설정
├── firebase-applet-config.example.json # Firebase 설정 예시 파일 (실제 키 미포함)
├── index.html                   # HTML 엔트리 및 SEO/OG 메타데이터
├── package.json                 # 의존성 및 실행/빌드 스크립트
├── package-lock.json            # npm 의존성 잠금 파일
├── vite.config.ts               # Vite + Tailwind + 정적 에셋 빌드 설정
├── server.ts                    # Express API 서버 및 프로덕션 정적 파일/SPA 서빙
├── public/
│   ├── favicon.svg              # 앱 파비콘
│   └── robots.txt               # 검색 크롤링 정책 (/api, /owner-sheets 비공개)
├── server/
│   ├── aiCoach.ts               # Gemini AI 맞춤 훈련 생성 & 성장 분석 (타임아웃·폴백 포함)
│   ├── auth.ts                  # scrypt 해싱, 세션 서명/검증, HttpOnly 쿠키 & CSRF 방어
│   ├── db.ts                    # SQLite 스키마 초기화 및 DATA_DIR 경로 해석
│   └── statsEngine.ts           # KBO 규칙 기반 경기 진행/이닝/타격·투수·수비 스탯 계산
└── src/
    ├── App.tsx                  # 메인 라우팅, 세션 복원, 테마·다국어(한국어/영어) 셸
    ├── main.tsx                 # React 엔트리포인트
    ├── index.css                # Tailwind CSS v4 스타일
    ├── types.ts                 # 프런트엔드 TypeScript 타입 정의
    ├── assets/images/           # 로그인 배경 등 정적 이미지 에셋
    ├── lib/
    │   ├── api.ts               # API 요청 래퍼 (쿠키 + Bearer + VITE_API_BASE_URL)
    │   ├── googleSheets.ts      # 관리자 전용 Google Sheets 생성/동기화 유틸 (환경변수/로컬 JSON 자동 지원)
    │   └── i18n.tsx               # 한국어/영어 다국어 컨텍스트
    └── components/              # 화면별 UI 컴포넌트 (Auth, Dashboard, LiveGame, Stats, AI, Ranking, Settings, OwnerSheets)
```

---

## 3. 환경변수 목록 및 설정 방법

로컬 개발 시 `.env.example`을 복사해 `.env` 파일을 만들고 값을 채우세요. (배포 플랫폼에서는 대시보드의 **Environment Variables / Secrets** 메뉴에 등록합니다.)

| 변수명 | 필수 여부 | 설명 |
| --- | --- | --- |
| `GEMINI_API_KEY` | AI 기능용 권장 | Google AI Studio에서 발급한 Gemini API 키 (서버 전용, 미설정 시 규칙 기반 기본 코칭으로 동작) |
| `SESSION_SECRET` | 프로덕션 권장 | 세션 토큰 서명용 32자 이상의 랜덤 문자열 (미설정 시 `DATA_DIR/.session_secret` 자동 생성) |
| `DATA_DIR` | 프로덕션 권장 | SQLite DB가 저장될 영구 볼륨 폴더 경로 (예: Render `/var/data`) |
| `APP_URL` | 프로덕션 권장 | 실제 배포된 웹사이트 주소 (예: `https://tb-app.onrender.com`, CORS 허용 출처에 사용) |
| `ALLOWED_ORIGINS` | 선택 | 프런트/백엔드를 분리 배포할 경우 허용할 쉼표 구분 Origin 목록 |
| `OWNER_PASSCODE` | 선택 | `/owner-sheets` 단독 접속용 관리자 비밀번호 (미설정 시 첫 접속 화면에서 1회 등록 가능) |
| `OWNER_EMAIL` / `VITE_OWNER_EMAIL` | 선택 | 앱 내 관리자 전용 Google Sheets 메뉴가 표시될 이메일 (기본값: `gloriajin55navercom@skuniv.ac.kr`) |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID` | 관리자 Google Sheets용 | 배포 환경에서 `firebase-applet-config.json` 없이도 기존 Firebase Auth + Google Sheets 연동을 그대로 유지하기 위한 환경변수 (로컬에서는 `firebase-applet-config.json` 자동 인식) |
| `PORT` | 선택 | 서버 포트 (기본값: `3000`, 배포 플랫폼이 자동 주입) |
| `VITE_API_BASE_URL` | 선택 | 프런트와 백엔드 도메인이 다를 때만 지정 (동일 서버 배포 시 비워둠) |

> **보안 주의**: `GEMINI_API_KEY`, `SESSION_SECRET`, `OWNER_PASSCODE`에는 절대 `VITE_` 접두사를 붙이지 마세요. `.env`, `firebase-applet-config.json`, `data/` 폴더는 `.gitignore`에 의해 GitHub 업로드에서 자동 제외됩니다.

---

## 4. 배포 방식 안내 (중요: GitHub Pages만으로는 불가)

이 앱은 **Express 백엔드 API (`/api/*`)**, **SQLite 데이터베이스**, **서버 측 Gemini API 호출**을 포함하는 풀스택 앱입니다.
**GitHub Pages**는 정적 HTML/JS 파일만 호스팅하므로 백엔드 API와 DB, 비밀 API 키를 실행할 수 없습니다.

따라서 GitHub 저장소와 연결하여 **Node.js 웹 서비스(또는 Docker)**를 지원하는 플랫폼에 배포해야 합니다.

### 추천 배포 플랫폼
1. **Render** (`render.yaml` 포함 — 영구 디스크로 SQLite 보존)
2. **Railway** (`Dockerfile` 또는 Node 22 자동 감지 + Volume 연결)
3. **Google Cloud Run** (`Dockerfile` 기반, 단 영구 DB가 필요하면 영구 스토리지 마운트 권장)

---

## 5. GitHub 저장소 업로드 순서 (초보자용)

1. **GitHub에서 새 저장소(Repository) 만들기**
   - GitHub 로그인 후 오른쪽 위 `+` → **New repository** 클릭
   - 이름 예: `tb-training-baseball` 입력, Public 또는 Private 선택 후 **Create repository** 클릭
2. **민감한 파일 제외 확인**
   - 프로젝트 루트의 `.gitignore`에 `.env`, `data/`, `*.sqlite*`, `.session_secret`, `dist/`가 포함되어 있는지 확인합니다.
3. **로컬 터미널에서 GitHub로 업로드**
   ```bash
   git init
   git add .
   git status          # .env 나 data/*.sqlite 파일이 목록에 없는지 반드시 확인!
   git commit -m "Initial commit: TB (Training Baseball)"
   git branch -M main
   git remote add origin https://github.com/<내-아이디>/<저장소-이름>.git
   git push -u origin main
   ```

---

## 6. 실제 웹사이트 배포 방법 (Render 기준)

1. [Render](https://render.com)에 GitHub 계정으로 로그인합니다.
2. **New +** → **Blueprint** 선택 후 방금 올린 GitHub 저장소를 선택합니다 (`render.yaml` 자동 인식).
   - 또는 **New Web Service** 선택 후 아래 값을 직접 입력할 수도 있습니다:
     - **Build Command**: `npm ci && npm run build`
     - **Start Command**: `NODE_ENV=production npm start`
     - **Health Check Path**: `/api/health`
     - **Disk (영구 디스크)**: Mount Path `/var/data` 추가
3. **Environment** 탭에서 환경변수 입력:
   - `GEMINI_API_KEY`: 본인 Gemini API 키 입력
   - `APP_URL`: Render가 발급한 서비스 URL (예: `https://tb-training-baseball.onrender.com`)
   - `OWNER_PASSCODE`: 관리자 콘솔용 비밀번호 (6자 이상)
4. **Deploy** 완료 후 발급된 `https://...` 주소로 접속합니다.
5. **(관리자 Google Sheets 사용 시 필수)** Firebase Console → Authentication → Settings → **Authorized domains**에 배포된 도메인(예: `tb-training-baseball.onrender.com`)을 추가해야 Google 로그인 팝업이 정상 동작합니다.

---

## 7. 로컬 실행 및 테스트 명령어

```bash
# 1) 패키지 설치
npm ci

# 2) 개발 서버 실행 (Vite + Express 통합, http://localhost:3000)
npm run dev

# 3) 타입 검사 및 프로덕션 빌드
npm run lint
npm run build

# 4) 프로덕션 모드로 직접 실행 확인
NODE_ENV=production npm start
```

---

## 8. 배포 후 기능 확인 체크리스트

1. **서버 상태**: 브라우저에서 `<배포URL>/api/health` 접속 시 `{"ok":true,"service":"TB (Training Baseball)","db":"connected",...}` 확인
2. **로그인·회원가입·세션 유지**: 회원가입 → 로그인 → 신체 정보 입력 → 브라우저 새로고침(F5) 후에도 로그인 상태 유지 확인 → 로그아웃 확인
3. **경기 기록 & 스탯**: 경기 시작 → 타자/투수 등록(투수는 타순 미포함) → 타석/주루/수비 입력 → 이전 경기 결과 및 내 스탯(타율/출루율/장타율/ERA/그래프) 반영 확인
4. **AI 맞춤 훈련**: 내 스탯 → AI 맞춤 훈련 이동 → **프로그램 생성** 클릭(로딩 후 맞춤 드릴 표시) → **AI 성장 분석** 클릭(0 기준선 및 훈련 데이터 변화 그래프 확인)
5. **관리자 Google Sheets (소유자 계정 전용)**: 일반 사용자 화면에서는 시트 버튼이 보이지 않음을 확인하고, 소유자 계정으로 `/owner-sheets` 접속 후 2개 시트 동기화 확인
