# 🌬️ AirClass — 팀원 가이드

스마트 교실 공기질 관리 시스템 **AirClass** 저장소예요.
이 문서는 팀원이 저장소를 받아서 실행하고, 작업을 올리는 방법을 정리한 가이드예요.

> 📄 **프로젝트 소개**(왜 만들었는지, 주요 기능, 시스템 구성)는 [PROJECT.md](PROJECT.md)를 봐 주세요.

---

## 1. 처음 시작하기

1. GitHub 초대 메일(또는 🔔 알림)에서 **Accept invitation**을 눌러요.
2. 저장소를 받아요.
   ```bash
   git clone https://github.com/chanyoungjoo/IoT-Term-Project.git airclass
   cd airclass
   ```
3. 보고 싶은 부분을 실행해요.

| 폴더 | 내용 | 실행 | 자세한 설명 |
|---|---|---|---|
| `web/` | 관리자 웹 | `cd web && npm install && npm run dev` | [web/README.md](web/README.md) |
| `app/` | 선생님 앱 + AirChat | `cd app && npm install && npx expo start` | [app/README.md](app/README.md) |
| `server/` | AirChat API 서버 | `cd server && npm install && npm run dev` (`.env` 필요) | [server/README.md](server/README.md) |
| `pm_predict/` | 실외 PM2.5 3시간 예측 (Python) | `pip install -r requirements.txt` 후 각 스크립트 실행 | [pm_predict/README.md](pm_predict/README.md) |
| `sensor/` | PMS7003·SCD41 테스트 펌웨어 + 대시보드 | ESP32에 `main.py`로 업로드 | [sensor/README.md](sensor/README.md) |
| `shared/` | 웹·앱 공용 더미 데이터와 판정 규칙 | 직접 실행하지 않음 | — |
| `deploy/` | 라즈베리파이 배포 설정 (Dockerfile, nginx) | 아래 6번 참고 | — |

> 실행하지 않고 화면만 보고 싶으면 공유된 배포 주소로 접속해요. `/`는 관리자 웹, `/app/`은 앱이에요.

---

## 2. 작업 흐름 (브랜치 → PR → 머지)

`main`은 **항상 동작하는 상태**로 유지해요. 라즈베리파이는 `main`만 받아서 배포해요.
그래서 `main`에 바로 push하지 않고, **기능마다 브랜치를 만들어 PR로 합쳐요.**

```bash
# 1) 최신 main에서 새 브랜치 만들기
git switch main
git pull origin main
git switch -c feat/작업이름          # 예: feat/web-alert, fix/app-login

# 2) 작업 후 내 폴더만 추가해서 커밋
git add web                           # git add . 대신 작업한 폴더를 지정
git status                            # 올라갈 파일 확인
git commit -m "feat(web): 알림 필터 추가"
git push -u origin feat/작업이름

# 3) GitHub에서 PR 만들기 → 확인 → Merge

# 4) 머지 후 정리
git switch main
git pull origin main
git branch -d feat/작업이름
```

### 브랜치 이름

| 접두어 | 언제 | 예 |
|---|---|---|
| `feat/` | 새 기능 | `feat/sensor-mqtt` |
| `fix/` | 버그 수정 | `fix/app-login` |
| `docs/` | 문서만 수정 | `docs/readme-guide` |
| `chore/` | 설정·정리 | `chore/untrack-graphify` |

### 커밋 메시지

`종류(폴더): 무엇을 했는지` 형식으로 써요.

```
feat(app): 창문 카드 애니메이션
fix(server): 빈 메시지 400 처리
docs(pm_predict): README 정리
```

---

## 3. 꼭 지켜 주세요

| 하지 말 것 | 이유 |
|---|---|
| `.env`, API 키 커밋 | `server/.env`에 Claude API 키가 있어요. 깃에 올라가면 누구나 쓸 수 있어요. 형식은 `server/.env.example`을 참고해요 |
| `main`에 바로 push | 라즈베리파이 배포가 깨질 수 있어요 |
| `git add .` | 다른 폴더의 임시 파일, 데이터셋, 로그가 같이 올라갈 수 있어요. 작업한 폴더만 지정해요 |
| 데이터셋·결과물 커밋 | `pm_predict/iot_dataSet/`, `outputs/`는 용량이 커서 깃에서 제외돼 있어요 |
| 커밋하지 않고 브랜치 바꾸기 | 수정한 파일이 다른 브랜치 버전으로 바뀌거나 지워질 수 있어요. **바꾸기 전에 항상 `git status`** |
| 상의 없이 패키지 추가·`npm audit fix` | 버전이 바뀌면 다른 사람 환경이나 라즈베리파이 빌드가 깨질 수 있어요 |

---

## 4. 자주 겪는 문제

| 증상 | 해결 |
|---|---|
| `git pull`했더니 충돌(conflict) | 표시된 파일을 열어 `<<<<<<<` ~ `>>>>>>>` 부분을 정리하고 `git add` → `git commit` |
| 브랜치를 바꿨더니 내 수정이 사라짐 | 커밋 전이었다면 에디터의 실행 취소나 로컬 기록으로 복구. 앞으로는 커밋 후 바꾸기 |
| 수정했는데 파일이 예전 내용으로 돌아감 | 에디터에 열린 탭이 예전 내용으로 자동 저장했을 수 있어요. 탭을 닫거나 다시 불러오기 |
| 앱에서 AirChat이 "기본 응답 모드" | 서버 연결이 안 된 상태예요. `app/.env`의 `EXPO_PUBLIC_API_URL` 확인 |

---

## 5. 문서 위치

| 문서 | 내용 |
|---|---|
| [PROJECT.md](PROJECT.md) | 프로젝트 소개, 주요 기능, 시스템 구성, 앞으로 할 일 |
| `web/`, `app/`, `server/`, `pm_predict/`, `sensor/` 의 `README.md` | 각 부분의 구조와 실행 방법 |
| `CLAUDE.md` | Claude Code로 작업할 때의 규칙 |

---

## 6. 라즈베리파이 배포 (담당자)

라즈베리파이는 **`main`만** 받아서 배포해요. PR이 머지된 뒤에 담당자가 실행해요.

```bash
cd ~/airclass
git pull origin main
docker compose up -d --build        # 웹(/) · 앱(/app/) · AirChat(/api/)
curl -s localhost/api/health        # "keySet":true면 AirChat 연결 완료
```

처음 설치와 공개 주소 설정은 [PROJECT.md](PROJECT.md)의 **라즈베리파이 배포**를 참고해요.
