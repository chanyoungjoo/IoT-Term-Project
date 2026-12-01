# web/ — 관리자 웹 (행정실)

React + Vite + react-router-dom, JavaScript. 루트 `CLAUDE.md`의 공통 규칙을 먼저 따른다.

## 규칙

- 데이터는 `src/api.js`(`getSnapshot`)만 거쳐서 가져온다. 화면 컴포넌트에서 `shared/dummyData.js`를 직접 import하지 않는다.
- 판정 기준과 자동 제어는 `shared/rules.js`를 쓴다. 기준값(35, 1000, 36 등)을 화면 코드에 직접 쓰지 않는다.
- 화면을 만들거나 크게 바꾸기 전에 해당 `docs/` 기준 이미지를 먼저 확인한다.
- 공용 컴포넌트(카드, 상태 배지, 스위치, 수치 카드)는 `src/ui.jsx`에 두고 재사용한다.
- 접근성: 클릭 요소는 실제 `<button>`/`<a>`, 아이콘 버튼에는 `aria-label`.
- 디자인 토큰(색·폰트·radius·그림자)은 루트 `CLAUDE.md`의 표를 따른다.

## 화면과 기준 이미지

### 관리자 웹 (1440px 기준, 반응형)
| 화면 | 기준 이미지 | 핵심 요소 |
|---|---|---|
| 메인 대시보드 | `docs/web_dashboard.png` | 사이드바, 요약 5개, 층별 교실 맵(복도·계단 배치), 실외 그래프, 선택 교실 상세 패널, 실시간 알림, **시연용 시나리오 버튼** |
| 교실별 모니터링 | `docs/web_monitoring.png` | 확인 필요 교실 카드, 검색·층·상태 필터, 정렬 가능한 24개 교실 표, 6시간 CO₂ 스파크라인 |
| 장치 제어 | `docs/web_device.png` | 장치 현황(창문 열림·추천 수 포함), 일괄 제어 3단계(창문 모두 닫기 포함), 교실 장치 목록(모드·풍량·전원·**창문 상태와 열기/닫기, 추천 표시**), 자동 제어 규칙 토글, 제어 기록 |
| 교실 상세 | `docs/web_room.png` | 24시간 CO₂/PM2.5 추이(탭 전환), 장치 제어 이력, 적용된 규칙 기록 |

## 검증

```bash
npm run lint     # oxlint (warning은 통과, error는 실패)
npm test         # src/api.test.js — 시나리오별 자동 제어 결과
npm run build    # vite 프로덕션 빌드
```

- `shared/rules.js`를 바꾸면 `src/api.test.js`에 시나리오 테스트를 추가한다.
- 라우트를 추가·변경하면 `deploy/nginx.conf`의 새로고침 처리(`try_files`)도 확인한다.
