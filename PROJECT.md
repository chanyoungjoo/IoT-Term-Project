# 🌬️ AirClass — 스마트 교실 공기질 관리 시스템

> 교실 안 공기(PM2.5 · CO₂ · 온습도)와 바깥 미세먼지를 함께 보고
> **공기청정기를 자동으로 제어**하고, **창문 열기·닫기를 추천**해 선생님이 **버튼 한 번으로 실행**하게 하는 IoT 시스템이에요.
> 선생님은 **AirChat**에게 말로 부탁해 예약과 자동화 규칙도 만들 수 있어요. 🏫

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![Expo](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo&logoColor=white)
![Claude](https://img.shields.io/badge/AirChat-Claude%20Haiku-D97757)
![Status](https://img.shields.io/badge/단계-프로토타입-3a70fc)

> [!NOTE]
> 웹·앱은 **더미 데이터**(시연용)와 **라이브 데이터**(실제 센서·공공 API)를 화면의 버튼으로 전환해요. 장치(ESP32)는 학교 라즈베리파이의 io7 엣지에 붙고, 웹·앱·API 서버는 EC2에서 돌아요.

---

## 🤔 왜 만들었나요?

교실은 CO₂가 금방 오르지만, 바깥 미세먼지가 나쁜 날 무작정 창문을 열면 오히려 공기가 나빠져요.
AirClass는 **실내 값과 실외 값을 함께 판단**해 지금 해야 할 행동을 알려 줘요.

| 상황 | AirClass의 동작 |
|---|---|
| 실내 PM2.5 ≥ 35 | 🌀 공기청정기 자동 ON |
| CO₂ ≥ 1,000 + 바깥 공기 양호 | 🪟 **창문 열기 추천** → 앱에서 원탭 실행 |
| CO₂ ≥ 1,000 + 바깥 공기 나쁨 | 🚫 **창문 닫기 추천** + 공기청정기 가동 |
| 모두 정상 | 😴 절전 대기 |

창문은 **반자동**이에요. 시스템은 추천만 하고, 실제로 여닫는 건 사람이 버튼을 누르거나 시각을 정해 예약해야 해요. (학생 안전 — 손 끼임 방지)

---

## ✨ 주요 기능

**📱 사용자 앱 (담임 선생님)**
- 내 교실 공기질과 실내·외 비교, 상태에 따라 바뀌는 홈 화면
- 창문 열기·닫기 추천과 원탭 실행, 공기청정기 ON/OFF · 자동 모드
- 오늘의 공기 기록, 로그인 · 회원가입

**🤖 AirChat (앱 안의 교실 공기 도우미)**
- "1분 뒤에 청정기 켜줘" → **예약** 제안
- "CO₂ 1,000 넘고 바깥 괜찮으면 창문 열어줘" → **자동화 규칙** 제안
- "청정기 왜 켜졌어?" → 제어 기록을 찾아 설명
- AirChat은 장치를 **직접 움직이지 않아요**. 예약·규칙은 카드로 제안하고, 선생님이 확인해야 등록돼요.
- 서버에 연결되지 않으면 앱 안의 **기본 응답 모드**로 자동 전환돼요.

**🖥️ 관리자 웹 (행정실)**
- 층별 교실 상태 맵, 오늘 실내·실외 PM2.5 추이
- 교실별 모니터링, 장치 일괄 제어, 교실 상세
- 알림 이력(처리 상태 · CSV), 설정(기준값 · 교실 담임), 로그인 · 계정

---

## 🧩 시스템 구성

```mermaid
flowchart LR
    S["📟 센서 노드 ×3<br/>실외 PM · 실내 PM · CO₂"] --> PI
    subgraph PI["🍓 학교 라즈베리파이 (io7 엣지)"]
        BR["로컬 브로커"]
        RULE["io7app<br/>자동 제어"]
        GW["게이트웨이"]
    end
    RULE -->|릴레이| P["🌀 공기청정기"]
    PI -->|서보 · 사람이 누른 명령만| W["🪟 창문"]
    GW <-->|MQTT TLS| CLOUD
    subgraph EC2["☁️ EC2 (No-IP 도메인)"]
        CLOUD["io7 클라우드 브로커"]
        BE["AirClass API 서버<br/>/api/live · /api/chat"]
        NG["nginx (HTTPS)"]
    end
    CLOUD --> BE
    OPEN["🛰️ 공공 API<br/>에어코리아 · 기상청"] --> BE
    AC["🤖 Claude Haiku"] <--> BE
    NG --> WEB["🖥️ 관리자 웹"]
    NG --> APP["📱 선생님 앱"]
```

자세한 장치·토픽 약속은 [MQTT.md](MQTT.md)를 봐요.

웹과 앱은 `web/src/api.js`, `app/src/api.js` **한 파일만 거쳐** 데이터를 가져와요. 실제 백엔드로 바꿀 때는 이 파일만 교체하면 돼요.
상태 판정과 창문 추천 로직은 `shared/rules.js` 한 곳에 있고 웹·앱이 같이 써요.

---

## 📁 폴더 구조

```
airclass/
├── shared/      # 웹·앱 공용: 더미 데이터, 상태 판정 · 자동 제어 규칙
├── web/         # 관리자 웹 (React + Vite)
├── app/         # 사용자 앱 (Expo / React Native) + AirChat 화면
├── server/      # AirClass API 서버 (AirChat, 공공 API, 라이브 데이터)
├── pm_predict/  # 실외 PM2.5 3시간 예측 (Python)
├── sensor/      # 센서 테스트 펌웨어 (ESP32 MicroPython) + 대시보드
├── deploy/      # EC2 배포 (Dockerfile, nginx 설정)
└── docker-compose.yml
```

---

## 🚀 실행 방법

```bash
# 관리자 웹
cd web && npm install && npm run dev      # http://localhost:5173

# 사용자 앱
cd app && npm install && npx expo start   # Expo Go로 QR 스캔
```

## ☁️ 배포

### EC2 (웹 · 앱 · API 서버 · io7 클라우드)

1. **io7 클라우드 설치:** [io7-platform-cloud](https://github.com/io7lab/io7-platform-cloud)의 `setup/` 스크립트로 설치해요 (기준 버전은 [IO7.md](IO7.md)). 설치할 때 정한 MQTT 계정과 콘솔 계정은 따로 적어 둬요.
2. **HTTPS 인증서:** No-IP 도메인으로 Let's Encrypt 인증서를 받아요 (io7의 `get_letsencrypt_cert.sh`). 이 인증서는 우리 nginx(443)가 써요. io7 MQTT는 1883 평문이라 인증서를 쓰지 않아요. `cert.crt`, `cert.key`를 `deploy/certs/`(깃 제외)에 복사해요.
3. **웹 · 앱 · API 배포:**

```bash
git clone https://github.com/chanyoungjoo/IoT-Term-Project.git airclass && cd airclass
cp server/.env.example server/.env        # 키·MQTT 접속 정보 입력 (깃에 올리지 않기)
docker compose -f docker-compose.yml -f docker-compose.ec2.yml up -d --build
curl -sk https://localhost/api/health
```

4. **보안그룹:** 80·443 공개, 1883(MQTT)은 학교 공인 IP·관리자 IP만, 22·3000(io7 콘솔)·3003(Grafana)은 관리자 IP만, 8883은 닫기.

업데이트할 때는 `git pull` 후 3번의 `docker compose` 명령만 다시 실행하면 돼요.

> [!NOTE]
> 인증서를 갱신할 때 80번 포트가 필요하면 `docker compose stop airclass`로 잠깐 웹을 멈추고 갱신한 뒤 다시 띄워요.

### 학교 라즈베리파이 (io7 엣지)

- io7 edge가 설치돼 있어요. 게이트웨이를 EC2의 io7 클라우드(No-IP 도메인, 1883)에 연결해요.
- io7app(자동 제어)을 여기서 돌려요. 인터넷이 끊겨도 자동 제어는 계속돼요.
- ESP32는 라파의 **내부 IP**로 접속해요. 라파 내부 IP는 바뀌지 않게 고정해 둬요.

> [!WARNING]
> 배포 주소는 링크를 아는 누구나 접속할 수 있어요. 데모 계정(admin/1234)은 실제 서버 연결 전에 지워야 하고, 장치 제어에는 비밀번호가 없어서 주소를 아는 누구나 조작할 수 있어요. 팀 밖에 공개하려면 서버 로그인을 먼저 붙여요.

---

## 🗺️ 앞으로 할 일

- [ ] 실제 장치 연결: 센서 · 공기청정기 · 창문(서보 + 리드 스위치) → 학교 라파 io7 엣지 → EC2 → `/api/live`
- [ ] AirChat 규칙을 실제 규칙 엔진에 등록
- [ ] **지역사회 제안**: ML 실외 미세먼지 예측 · 사전 환기 알림, 공기청정기 풍량 자동 조절, 도서관 · 지역아동센터로 확장
- [ ] 앱 푸시 알림

---

<p align="center">🌬️ <b>AirClass</b> — 우리 교실 공기, 한눈에 보고 바로 행동해요.</p>
