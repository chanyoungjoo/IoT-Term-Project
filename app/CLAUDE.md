# app/ — 사용자 앱 (담임 선생님) + AirChat

Expo SDK 58 + expo-router, **JavaScript** (TypeScript 아님). 루트 `CLAUDE.md`의 공통 규칙을 먼저 따른다.
Expo 일반 지침은 같은 폴더의 `AGENTS.md`(Expo 템플릿)를 참고하되, 이 프로젝트는 TypeScript를 쓰지 않으므로 `tsc`는 해당 없다.

## 규칙

- 라우트는 `src/app/`에만 둔다 (탭: index 홈, control 제어, airchat, forecast 기록, settings). 컴포넌트·훅은 `src/` 아래 다른 파일로.
- 데이터는 `src/api.js`만 거친다. 판정 기준은 `shared/rules.js`를 쓴다 (`metro.config.js`의 `watchFolders`로 `shared/`를 포함).
- 패키지는 `npx expo install <패키지>`로 추가하고, **실행 전에 확인을 받는다.**
- 애니메이션은 React Native `Animated`만 쓰고, iOS '동작 줄이기' 설정을 따른다.
- 그라데이션은 홈 히어로와 AirChat에만 쓰고, 나머지는 단색.

## AirChat 원칙

- AirChat은 장치를 **직접 제어하지 않는다.** 예약·규칙은 제안 카드로만 만들고, 사용자가 카드 버튼을 눌러야 등록된다. "지금 바로" 제어는 제어 탭의 일이다.
- 서버 응답(`remoteReply`)과 기본 응답 모드(`reply`)는 출력 모양이 같아야 한다 (`{ text, card?, note?, chips }`).
- 청정기를 끄는 규칙에는 "PM2.5 35 이상이면 다시 켜기" 같은 안전 예외가 반드시 붙는다.
- 시각 계산·카드 생성·등급 판단은 코드가 한다. LLM 응답을 그대로 신뢰하지 않는다.

## 화면과 기준 이미지

### 사용자 앱 (390×844 기준)
| 화면 | 기준 이미지 | 핵심 요소 |
|---|---|---|
| 홈 (3가지 상태) | `docs/app_home_normal.png`, `docs/app_home_co2.png`, `docs/app_home_outdoor.png` (한눈에: `docs/slide_app_home_3states.png`) | 상태색 히어로(정상 파랑 / CO₂ 높음 주황 / 실외 나쁨 남색), 로고, 교실 선택, **창문 그림 + 교실 안 CO₂ / 바깥 PM2.5**, 히어로 바로 아래 **창문 카드(상태 + 추천 + 원탭 실행, `WindowCard.jsx`)**, 수치 카드 2×2, 실내·외 비교 |
| 제어 / 예측·알림 / 설정 | `docs/app_control.png`, `docs/app_forecast.png`, `docs/app_settings.png` | 창문 카드([열기][닫기]) + 공기청정기 간단 카드(전원·풍량), 토글 2개(공기청정기 자동 제어, 창문 추천 알림) / 시간대별 막대그래프 + 알림 목록 / 내 교실·기준값·계정 |

- 하단 탭바는 **떠 있는 둥근 형태**, 선택 탭은 연한 파랑 배경.

## 검증

```bash
npm run build:web    # expo export -p web → dist/ (CI에서도 실행)
npx expo start       # 실제 동작 확인은 Expo Go로
```
