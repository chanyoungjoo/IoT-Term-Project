import { useEffect } from 'react';
import { Animated, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronDown, Cloud, Thermometer, Droplet, RadioTower, TriangleAlert } from 'lucide-react-native';
import { MaskIcon } from '../MaskIcon';
import { THRESHOLDS } from '../../../shared/rules';
import { weatherText } from '../../../shared/live';
import { currentTeacher, getRoomView, school, useControl, useLive, control } from '../api';
import { useAppState } from '../store';
import { C, GRAD, HERO, LEVEL } from '../theme';
import { useScrollTop } from '../useScrollTop';
import { Gradient } from '../Gradient';
import { T, Card, Header, MetricCard, Segmented } from '../ui';
import { FadeIn, PressScale, useAnimatedColor, useAnimatedTo } from '../motion';
import WindowArt from '../WindowArt';
import { CountText, SwapText } from '../textMotion';
import WindowCard from '../WindowCard';

const fmt = (n) => n.toLocaleString('ko-KR');
const inRange = (v, [lo, hi]) => v >= lo && v <= hi;
const floorText = (room) => (room.floor === 's' ? '특별실' : `${school.building} ${room.floor}층`);

export default function Home() {
  // 라이브 모드: 실제 센서값만 쓴다. 아직 받은 값이 없으면 더미로 채우지 않고 '데이터 없음' 화면
  const live = useLive();
  if (live && !live.view) return <LiveEmpty live={live} />;
  return <HomeBody live={live} />;
}

function HomeBody({ live }) {
  const insets = useSafeAreaInsets();
  const { roomId, setRoomId, demo, setDemo, windowEdits, setWindowOpen, user } = useAppState();
  // 탭에 들어올 때 항상 맨 위부터. 로그인·로그아웃 때도 맨 위로 (홈은 로그인 화면 뒤에 남아 있어서)
  const scrollRef = useScrollTop();
  useEffect(() => { scrollRef.current?.scrollTo({ y: 0, animated: false }); }, [user]);
  const { unlocked, pending, message: controlMessage } = useControl();
  const v = live ? live.view : getRoomView(roomId, demo, windowEdits[roomId]);
  const { sensor, decision, outPm, outState } = v;
  // 라이브 모드에서 실내 센서 미연결이면 sensor·decision이 null → 히어로는 기본(정상) 색, 숫자는 '-'
  const rule = decision?.rule ?? 5;
  const hero = HERO[rule];
  // 센서 하나만 고장(값 하나만 null)이면 그 칸만 '데이터 없음', 실내 센서 전체 미연결이면 '센서 미연결'
  const has = (k) => sensor?.[k] != null;
  const co2Lv = has('co2') && sensor.co2 >= THRESHOLDS.co2High ? 'warn' : 'ok';
  const pmLv = has('pm25') && sensor.pm25 >= THRESHOLDS.indoorPm25Bad ? 'bad' : 'ok';
  const tempOk = has('temperature') && inRange(sensor.temperature, THRESHOLDS.comfortTemp);
  const humOk = has('humidity') && inRange(sensor.humidity, THRESHOLDS.comfortHumidity);
  const NO = '센서 미연결';
  const noText = sensor ? '데이터 없음' : NO;
  const title = decision ? decision.title : '실내 센서 연결을\n기다리는 중이에요';
  const message = decision ? decision.message : '실내 센서가 연결되면 공기 상태를 판단해 알려 드려요.';
  const myRooms = currentTeacher.roomIds;
  const nextRoom = myRooms[(myRooms.indexOf(roomId) + 1) % myRooms.length];
  const onHero = hero.fg === '#ffffff';
  const heroBg = useAnimatedColor(hero.bg);

  return (
    <ScrollView ref={scrollRef} bounces={false} overScrollMode="never" style={{ backgroundColor: C.bg }} contentContainerStyle={{ paddingBottom: 120 }}>
      <Animated.View style={[s.hero, { backgroundColor: heroBg, paddingTop: insets.top }]}>
        <FadeIn key={`g${rule}`} from={0} duration={500} style={StyleSheet.absoluteFill}>
          <Gradient colors={GRAD.hero[rule]} glow={0.22} />
        </FadeIn>
        <Header
          tint={hero.fg} bubble={hero.chip}
          markBg={onHero ? 'rgba(255,255,255,0.22)' : hero.fg} markFg={onHero ? '#fff' : hero.bg}
        />
        <PressScale
          style={[s.roomPick, { backgroundColor: hero.chip }]} onPress={live ? undefined : () => setRoomId(nextRoom)}
          disabled={!!live} // 라이브 모드는 실제 연결 교실 1개뿐
          accessibilityRole="button" accessibilityLabel={`교실 선택: 지금 ${v.room.name}`}
          accessibilityHint={live ? undefined : `누르면 ${myRooms.length}개 교실을 차례로 바꿔요`}
        >
          <T w={700} size={16} color={hero.fg}>{v.room.name}</T>
          <T size={15} color={hero.sub}>{live ? (v.virtual ? '가상 센서' : '실제 센서') : floorText(v.room)}</T>
          {!live && <ChevronDown size={18} color={hero.fg} />}
        </PressScale>
        {live && (
          <View style={s.liveRow}>
            <View style={s.liveBadge}><T w={800} size={11} color="#fff">{v.virtual ? '가상 센서' : 'LIVE'}</T></View>
            <T size={13} color={hero.sub}>{live.ageText}</T>
          </View>
        )}

        {/* 숫자 카드(같은 폭) · 창문 그림 · 숫자 카드. 카드 폭이 같아서 숫자 길이가 달라져도 창문은 항상 가운데 */}
        <View style={s.compare}>
          <HeroMetric hero={hero} label="실내 CO₂" value={has('co2') ? fmt(sensor.co2) : '-'} unit="ppm" bad={co2Lv === 'warn'}
            status={!has('co2') ? noText : co2Lv === 'warn' ? '환기 필요' : '양호'} extra={has('co2') ? null : noText} />
          <WindowArt rule={rule} color={hero.fg} bg={hero.bg} />
          <HeroMetric hero={hero} label="실외 PM2.5" value={outPm ?? '-'} unit="㎍/㎥" bad={outState === 'bad'}
            status={outState === 'bad' ? '나쁨' : outState === 'good' ? '보통' : '알 수 없음'}
            extra={[
              outPm == null && v.outdoor?.api?.pm25Flag ? `측정 중단: ${v.outdoor.api.pm25Flag}` : null, // 공공 API Flag(통신장애 등)
              weatherText(v.outdoor?.weather).replace('기온 ', ''),
            ].filter(Boolean).join('\n')} />
        </View>

        {/* 제목·설명 (가운데 정렬). 상태가 바뀌면 이전 문구는 위로, 새 문구는 아래에서 올라옴 (textMotion.jsx) */}
        <View style={{ marginTop: 20 }}>
          <SwapText w={800} size={26} color={hero.fg} style={[s.center, { lineHeight: 34 }]} lineBreakStrategyIOS="hangul-word" accessibilityRole="header">
            {title}
          </SwapText>
          <SwapText size={15} color={hero.sub} style={[s.center, { lineHeight: 22 }]} containerStyle={{ marginTop: 6 }} lineBreakStrategyIOS="hangul-word">
            {message}
          </SwapText>
        </View>
      </Animated.View>

      <View style={s.body}>
        {/* 라이브: 받다가 끊기면 마지막 값임을 알린다 */}
        {live?.status === 'stale' && (
          <Card style={[s.staleCard]}>
            <TriangleAlert size={18} color={LEVEL.warn.fg} />
            <T w={600} size={14} color={LEVEL.warn.fg} style={{ flex: 1 }}>새 값이 들어오지 않아요 · {live.ageText}. 아래는 마지막으로 받은 값이에요.</T>
          </Card>
        )}
        {/* 창문 카드: 추천 + 원탭 실행 (지금 할 일 카드를 대신함) */}
        <FadeIn delay={100}>
          <WindowCard
            open={v.window?.open ?? false} online={v.window?.online} rec={v.windowRec} missing={!v.window}
            locked={!!live && (!unlocked || !!pending)} // 라이브: 제어 탭에서 비밀번호를 넣어야 열린다
            onSet={(open) => (live ? control.send('window', open ? 'open' : 'close') : setWindowOpen(roomId, open))}
            note={live ? (pending ? '명령을 보내고 장치를 확인하고 있어요' : unlocked ? controlMessage?.text : '제어 탭에서 비밀번호를 입력하면 열려요')
              : windowEdits[roomId] !== undefined ? `방금 창문을 ${windowEdits[roomId] ? '열었어요' : '닫았어요'}` : null}
          />
        </FadeIn>
        <FadeIn delay={120}>
          <View style={s.row}>
            <MetricCard icon={Cloud} label="CO₂" value={has('co2') ? fmt(sensor.co2) : '-'} unit="ppm" level={has('co2') ? co2Lv : 'none'}
              levelText={!has('co2') ? noText : co2Lv === 'warn' ? '환기 필요' : '양호'} ratio={has('co2') ? sensor.co2 / (THRESHOLDS.co2High * 1.6) : 0}
              mark={1 / 1.6} caption={`기준 ${fmt(THRESHOLDS.co2High)}ppm`} />
            <MetricCard icon={MaskIcon} label="PM2.5" value={has('pm25') ? sensor.pm25 : '-'} unit="㎍/㎥" level={has('pm25') ? pmLv : 'none'}
              levelText={!has('pm25') ? noText : pmLv === 'bad' ? '나쁨' : '양호'} ratio={has('pm25') ? sensor.pm25 / (THRESHOLDS.indoorPm25Bad * 1.6) : 0}
              mark={1 / 1.6} caption={`기준 ${THRESHOLDS.indoorPm25Bad}㎍/㎥`} />
          </View>
        </FadeIn>
        <FadeIn delay={190}>
          <View style={s.row}>
            <MetricCard icon={Thermometer} label="온도" value={has('temperature') ? sensor.temperature.toFixed(1) : '-'} unit="°C"
              level={!has('temperature') ? 'none' : tempOk ? 'ok' : 'warn'} levelText={!has('temperature') ? noText : tempOk ? '양호' : '확인'} ratio={has('temperature') ? sensor.temperature / 35 : 0}
              caption={`적정 ${THRESHOLDS.comfortTemp.join('~')}°C`} />
            <MetricCard icon={Droplet} label="습도" value={has('humidity') ? sensor.humidity : '-'} unit="%"
              level={!has('humidity') ? 'none' : humOk ? 'ok' : 'warn'} levelText={!has('humidity') ? noText : humOk ? '양호' : '확인'} ratio={has('humidity') ? sensor.humidity / 100 : 0}
              caption={`적정 ${THRESHOLDS.comfortHumidity.join('~')}%`} />
          </View>
        </FadeIn>
        <FadeIn delay={330}>
          <Card>
            <T w={700} size={17}>실내·외 PM2.5 비교</T>
            <CompareBar label="교실 안" value={sensor?.pm25} level={pmLv} />
            <CompareBar label="바깥" value={outPm} level={outState === 'bad' ? 'bad' : 'ok'} />
            <T size={13} color={C.textSub} style={{ marginTop: 10 }}>
              {!sensor ? '실내 센서가 연결되면 비교할 수 있어요.'
                : !has('pm25') ? '교실 안 PM2.5 값을 아직 받지 못했어요.'
                : outPm == null ? '바깥 값을 아직 받지 못했어요.'
                : outPm > sensor.pm25 ? `바깥이 교실보다 ${outPm - sensor.pm25}㎍/㎥ 더 탁해요.`
                : `교실이 바깥보다 ${sensor.pm25 - outPm}㎍/㎥ 더 탁해요.`}
            </T>
          </Card>
        </FadeIn>
        {!live && <FadeIn delay={400}>
          <Card style={{ gap: 10 }}>
            <T w={700} size={14} color={C.textSub}>시연용 상태 전환</T>
            <Segmented label="시연용 상태" value={demo} onChange={setDemo}
              options={[{ value: 'normal', label: '정상' }, { value: 'co2', label: 'CO₂ 높음' }, { value: 'outdoorBad', label: '실외 나쁨' }]} />
            {!v.isDemo && <T size={12} color={C.textSub}>시연값은 2학년 2반에만 적용돼요. 지금은 이 교실의 실제 더미값이에요.</T>}
          </Card>
        </FadeIn>}
      </View>
    </ScrollView>
  );
}

// 라이브 모드에서 아직 받은 값이 없을 때
function LiveEmpty({ live }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top, paddingHorizontal: 20 }}>
      <Header />
      <View style={s.emptyBox} accessibilityRole="summary">
        <RadioTower size={44} color={C.textSub} />
        <View style={s.liveBadge}><T w={800} size={11} color="#fff">LIVE</T></View>
        <T w={800} size={24} style={s.center}>데이터 없음</T>
        <T size={15} color={C.textSub} style={s.center}>{live.ageText}</T>
        <T size={13} color={C.textSub} style={[s.center, { lineHeight: 20 }]} lineBreakStrategyIOS="hangul-word">
          센서와 엣지 서버(라즈베리파이)가 켜져 있는지 확인해 주세요.
        </T>
      </View>
    </View>
  );
}

function CompareBar({ label, value, level }) {
  const max = THRESHOLDS.outdoorPm25Bad * 2;
  const fill = useAnimatedTo(Math.min(1, (value ?? 0) / max), { from: 0, duration: 900, delay: 400 });
  return (
    <View style={s.cmpRow} accessible accessibilityLabel={`${label} PM2.5 ${value ?? '알 수 없음'}`}>
      <T size={14} color={C.textSub} style={{ width: 52 }}>{label}</T>
      <View style={s.cmpTrack}>
        <Animated.View style={[s.cmpFill, { width: fill.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }), backgroundColor: LEVEL[level].bar }]} />
      </View>
      <T w={700} size={15} style={{ width: 36, textAlign: 'right' }}>{value ?? '-'}</T>
    </View>
  );
}

// 히어로 숫자 카드 (반투명, 가운데 정렬): 라벨 / 숫자 / 상태 칩
// extra: 카드 맨 아래 작은 한 줄 (실외: 날씨, 실내 미연결: '센서 미연결'). 카드 폭은 그대로라 창문 그림은 가운데 유지
function HeroMetric({ hero, label, value, unit, bad, status, extra }) {
  return (
    <View style={[s.metricCard, { backgroundColor: hero.glass }]} accessible accessibilityLabel={`${label} ${value}, ${status}${extra && extra !== status ? `, ${extra}` : ''}`}>
      <T w={600} size={13} color={hero.sub} numberOfLines={1}>{label}</T>
      {/* 숫자 + 단위를 한 줄에 (단위는 항상 표시) */}
      <View style={s.valueRow}>
        <CountText w={800} size={28} color={hero.fg} numberOfLines={1} value={value} />
        <T w={600} size={12} color={hero.sub} style={s.unit}>{unit}</T>
      </View>
      {/* 기준을 넘은 숫자에만 반전색 칩 */}
      {bad ? (
        <View style={[s.miniChip, { backgroundColor: hero.fg, alignSelf: 'center', marginTop: 2 }]}>
          <T w={700} size={12} color={hero.bg} numberOfLines={1}>{status}</T>
        </View>
      ) : null}
      {extra ? <T size={11} color={hero.sub} numberOfLines={3} style={[s.center, { marginTop: 2 }]}>{extra}</T> : null}
    </View>
  );
}

const s = StyleSheet.create({
  hero: { paddingHorizontal: 20, paddingBottom: 52 },
  roomPick: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999, marginTop: 8 },
  compare: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 22 },
  // 반투명 숫자 카드: 양쪽 같은 폭(flex: 1), 안의 내용은 가운데 정렬
  valueRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center' },
  unit: { marginLeft: 3 },
  metricCard: { flex: 1, alignSelf: 'stretch', justifyContent: 'center', alignItems: 'center', gap: 2, borderRadius: 16, paddingHorizontal: 8, paddingVertical: 11 },
  center: { textAlign: 'center' },
  miniChip: { alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, marginTop: 4 },
  // 히어로 위로 올라오는 시트: 위쪽 모서리만 둥글게, 카드는 이 시트 안에 놓인다
  body: { paddingHorizontal: 16, paddingTop: 20, marginTop: -28, gap: 12, backgroundColor: C.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  row: { flexDirection: 'row', gap: 12 },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  liveBadge: { backgroundColor: '#e03131', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  staleCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: LEVEL.warn.bg },
  emptyBox: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingBottom: 120 },
  cmpRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
  cmpTrack: { flex: 1, height: 10, borderRadius: 5, backgroundColor: '#eef1f7', overflow: 'hidden' },
  cmpFill: { height: '100%', borderRadius: 5 },
});
