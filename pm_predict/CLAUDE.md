# pm_predict/ — 실외 PM2.5 3시간 예측

Python (pandas, scikit-learn, statsmodels, matplotlib). 루트 `CLAUDE.md`의 공통 규칙을 먼저 따른다.

## 규칙

- 설정값(H=3, BAD=36, MAX_GAP=3, FEATURES, 경로)은 `config.py` 한 곳에서만 바꾼다.
- **특징 생성은 `features.py`의 `make_features()` 하나만 쓴다.** 학습과 (나중의) 라즈베리파이 추론이 같은 함수를 써야 한다.
- 특징에는 **지금과 과거 값만** 쓴다 (`shift(양수)`, `rolling`). 미래 값은 정답 `y`(`shift(-H)`) 하나뿐이다. 미래 관측 기상을 특징으로 쓰지 않는다.
- 정답은 채우기 전 원본(`target_pm25`)으로 만든다. 보간은 3시간 이하 빈칸만, 풍향은 직전 값, 강수는 채우지 않는다.
- 분할은 시간 순서: Train 2022~2023 / Valid 2024 / Test 2025. 경계 H시간은 제외한다. **무작위 K-Fold는 쓰지 않는다.** Test는 마지막에 한 번만 평가한다.
- 스케일러는 Train으로만 fit 한다. 모든 모델은 같은 행·같은 특징·`evaluate.py`의 같은 지표로 비교한다.
- 데이터(`iot_dataSet/`)와 결과물(`outputs/`, `*.pkl`)은 커밋하지 않는다.
- README의 결과표·설명은 실제로 실행한 결과만 적는다. 아직 하지 않은 실험은 "예정"으로 적는다.

## 검증

```bash
python -m py_compile *.py      # 문법 검사 (CI에서도 실행)
python preprocess.py           # 전처리 → iot_dataSet/iot_preprocessed.pkl
python linear_model.py         # 기준선·선형 모델 결과
```
