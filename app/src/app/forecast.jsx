// 기록 탭 (오늘의 공기 기록)
// - 실내 CO₂ / 실내 PM2.5 / 실외 PM2.5 하루 추세 (기준선 점선, 기준 넘은 구간은 선 색이 바뀜)
// - 그래프에는 값과 기준선만 둔다. 창문 열림·공기청정기 가동 기간과 환기 알림은 그래프 아래 별도 줄에 그려서, 기록이 많아도 선을 가리지 않는다
// - 기록이 없는 시간은 선을 잇지 않고 비워 둔다
// - 그래프 3개는 카드 하나에서 좌우로 넘겨 봄. 카드 위 이름 탭으로 지금 장을 표시하고 눌러서도 이동
// - 아래 '환기·공기청정 기록': 사건마다 한 줄 요약(제목·시각·결과), 누르면 단계가 펼쳐짐
// (파일 이름은 기존 라우트(/forecast)를 유지하려고 그대로 둔다)
import { useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { ClipPath, Defs, G, Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { Bell, ChartColumn, Check, ChevronDown, ChevronRight } from 'lucide-react-native';
import { PurifierIcon } from '../PurifierIcon';
import { WindowIcon } from '../WindowCard';
import { MaskIcon } from '../MaskIcon';
import { useDataMode, useHistory, useTrend } from '../api';
import { LivePending } from '../LiveTabs';
import { useAppState } from '../store';
import { C, FONT } from '../theme';
import { useScrollTop } from '../useScrollTop';
import { T, Card, Header } from '../ui';
import { FadeIn, PressScale } from '../motion';
import { CountText } from '../textMotion';
import {
  buildEpisodes, buildPeriods, duration, getTrend, hm, liveDay, minutesOver, zoom, CO2_LIMIT, PM_IN_LIMIT, PM_LIMIT,
} from '../history';

// 동작 종류별 색과 아이콘
const KIND = {
  alert: { fg: C.warn, bg: C.warnBg, Icon: ({ size, color }) => <Bell size={size} color={color} strokeWidth={2.2} /> },
  open: { fg: C.window, bg: C.windowBg, Icon: ({ size, color }) => <WindowIcon open size={size} color={color} /> },
  close: { fg: C.textSub, bg: '#eef1f7', Icon: ({ size, color }) => <WindowIcon open={false} size={size} color={color} /> },
  purOn: { fg: C.purifier, bg: C.purifierBg, Icon: ({ size, color }) => <PurifierIcon size={size} color={color} strokeWidth={2.2} /> },
  purOff: { fg: C.textSub, bg: '#eef1f7', Icon: ({ size, color }) => <PurifierIcon size={size} color={color} strokeWidth={2.2} /> },
  dust: { fg: C.badText, bg: C.badBg, Icon: ({ size, color }) => <MaskIcon size={size} color={color} strokeWidth={2.2} /> },
};
const PERIOD = { window: { fg: C.window, label: '창문 열림', lane: '창문' }, purifier: { fg: C.purifier, label: '공기청정기 가동', lane: '청정기' } };

export default function Trend() {
  return useDataMode() === 'live' ? <LiveTrend /> : <DemoTrend />;
}

function DemoTrend() {
  const { roomId } = useAppState();
  return <TrendView day={getTrend(roomId)} title="오늘의 공기 기록" />;
}

// 라이브: 서버에 저장된 최근 24시간 기록만 그린다. 없으면 더미 대신 안내
function LiveTrend() {
  const trend = useTrend();
  const history = useHistory();
  const day = liveDay(trend.data, history.data);
  if (day.co2.length || day.pmIn.length || day.pm.length || day.events.length) return <TrendView day={day} title="공기 기록" />;
  const loading = !trend.data && !history.data && !trend.error && !history.error;
  const failed = !trend.data && !history.data && (trend.error || history.error);
  return <LivePending title="기록" icon={ChartColumn}
    heading={loading ? '기록을 불러오고 있어요' : failed ? '기록을 불러오지 못했어요' : '저장된 기록이 없어요'}
    desc={failed ? '서버에 다시 연결되면 보여요.' : '센서 값과 장치 동작이 쌓이면 하루 추세와 환기 기록이 여기에 보여요.'} />;
}

function TrendView({ day, title }) {
  const scrollRef = useScrollTop(); // 탭에 들어올 때 항상 맨 위부터
  const insets = useSafeAreaInsets();
  // 라이브는 최근 3시간을 크게 보는 것이 기본. 그 안에 값이 없으면 24시간
  const [picked, setHours] = useState(null);
  const recent = [day.co2, day.pmIn, day.pm].some((l) => l.length > 0 && l.at(-1).m >= day.end - 180);
  const hours = picked ?? (recent ? 3 : 24);
  const view = day.live ? zoom(day, hours) : { start: day.start, points: (l) => l, periods: (l) => l };
  const co2 = view.points(day.co2), pmIn = view.points(day.pmIn), pm = view.points(day.pm);
  const periods = view.periods(buildPeriods(day.events, day.end));
  const episodes = buildEpisodes(day.events, { co2At: day.co2At, pmInAt: day.pmInAt }).reverse(); // 최근 사건이 위로
  const alerts = day.events.filter((e) => e.kind === 'alert' && e.m >= view.start);
  // 라이브에서는 값이 없는 항목이 있을 수 있다 (그 그래프 장은 뺀다)
  const co2Now = day.co2.at(-1)?.v;
  const pmInNow = day.pmIn.at(-1)?.v;
  const pmNow = day.pm.at(-1)?.v;
  const windows = periods.filter((p) => p.kind === 'window');
  const purifiers = periods.filter((p) => p.kind === 'purifier');
  const over = minutesOver(day.co2, CO2_LIMIT);

  return (
    <ScrollView ref={scrollRef} bounces={false} overScrollMode="never" style={{ backgroundColor: C.bg }} contentContainerStyle={[s.page, { paddingTop: insets.top }]}>
      <Header />
      <T w={800} size={26} accessibilityRole="header" style={{ marginTop: 8 }}>{title}</T>
      {day.live && (
        <View style={s.range} accessibilityRole="radiogroup" accessibilityLabel="그래프 기간">
          {[3, 24].map((h) => (
            <Pressable key={h} onPress={() => setHours(h)} style={[s.rangeBtn, h === hours && s.rangeOn]} accessibilityRole="radio" accessibilityState={{ checked: h === hours }} aria-checked={h === hours}>
              <T w={700} size={13.5} color={h === hours ? C.primaryDeep : C.textSub}>최근 {h}시간</T>
            </Pressable>
          ))}
        </View>
      )}

      {/* 그래프 3장: 좌우로 넘겨 보기 */}
      {/* 추이 값이 하나도 없으면(예: 서버를 막 켰거나 추이 조회 실패) 그래프 카드는 빼고 기록만 보여 준다 */}
      {(day.co2.length > 0 || day.pmIn.length > 0 || day.pm.length > 0) && <FadeIn delay={60}>
        <ChartPager pages={[
          day.co2.length > 0 && {
            key: 'co2', name: '실내 CO₂',
            head: <NowRow value={co2Now.toLocaleString()} unit="ppm" chip={co2Now >= CO2_LIMIT ? '기준 초과' : null} />,
            chart: (
              <TrendChart
                id="co2" data={co2} start={view.start} end={day.end} ticks={view.ticks} min={400} max={niceMax(co2, 1400, 200)} limit={CO2_LIMIT}
                color={C.primary} over={C.warn} height={180} periods={windows} alerts={alerts}
                label={`실내 CO₂ 추세. 지금 ${co2Now}ppm, 오늘 기준 ${CO2_LIMIT} 초과 ${duration(over)}`}
              />
            ),
            legend: <><Swatch kind="window" periods={windows} /><View style={s.legendItem}><View style={s.alertDot} /><T size={12} color={C.textSub}>환기 알림 {alerts.length}번</T></View></>,
          },
          day.pmIn.length > 0 && {
            key: 'pmIn', name: '실내 PM2.5',
            head: <NowRow value={pmInNow} unit="㎍/㎥" chip={pmInNow >= PM_IN_LIMIT ? '기준 초과' : null} />,
            chart: (
              <TrendChart
                id="pmIn" data={pmIn} start={view.start} end={day.end} ticks={view.ticks} min={0} max={niceMax(pmIn, 60, 20)} limit={PM_IN_LIMIT}
                color={C.navy} over={C.bad} height={180} periods={purifiers}
                label={`실내 PM2.5 추세. 지금 ${pmInNow}, 기준 ${PM_IN_LIMIT}`}
              />
            ),
            legend: <Swatch kind="purifier" periods={purifiers} />,
          },
          day.pm.length > 0 && {
            key: 'pm', name: '실외 PM2.5',
            head: <NowRow value={pmNow} unit="㎍/㎥" chip={pmNow >= PM_LIMIT ? '나쁨' : null} />,
            chart: (
              <TrendChart
                id="pm" data={pm} start={view.start} end={day.end} ticks={view.ticks} min={0} max={niceMax(pm, 60, 20)} limit={PM_LIMIT}
                color="#8a94ad" over={C.bad} height={180}
                label={`실외 PM2.5 추세. 지금 ${pmNow}, 나쁨 기준 ${PM_LIMIT}`}
              />
            ),
          },
        ].filter(Boolean)} />
      </FadeIn>}

      {/* 사건 카드 */}
      <View style={[s.rowBetween, { marginTop: 22, marginBottom: 2 }]}>
        <T w={700} size={17}>환기·공기청정 기록</T>
        <T size={12} color={C.textSub}>{episodes.length}건</T>
      </View>
      {episodes.length === 0 && (
        <Card style={{ marginTop: 10 }}><T color={C.textSub}>오늘은 환기·공기청정 기록이 없어요.</T></Card>
      )}
      {episodes.length > 0 && (
        <FadeIn delay={160}><Card style={{ marginTop: 10, paddingVertical: 2 }}>
          {episodes.map((ep, i) => <Episode key={ep.id} ep={ep} first={i === 0} />)}
        </Card></FadeIn>
      )}
    </ScrollView>
  );
}

// 눈금 최댓값: 값이 기본 눈금을 넘으면 잘리지 않게 step 단위로 늘린다
const niceMax = (list, base, step) => Math.max(base, Math.ceil(Math.max(...list.map((p) => p.v)) / step) * step);

// 범례 한 칸: 기간 색 네모 + 이름 + 횟수·합계 시간
function Swatch({ kind, periods }) {
  const p = PERIOD[kind];
  const total = periods.reduce((sum, v) => sum + v.b - v.a, 0);
  return (
    <View style={s.legendItem}>
      <View style={[s.swatch, { backgroundColor: p.fg }]} />
      <T size={12} color={C.textSub}>{p.label} {periods.length}번{total > 0 && ` · ${duration(total)}`}</T>
    </View>
  );
}

// 카드 머리: 이름 · 현재 값 + 단위 · (문제일 때만) 칩
function NowRow({ label, value, unit, chip }) {
  return (
    <View style={s.rowBetween}>
      <View>
        {label ? <T size={12} color={C.textSub}>{label}</T> : null}
        <View style={s.valueRow}>
          <CountText w={800} size={28} value={value} />
          <T size={13} color={C.textSub} style={{ marginLeft: 3 }}>{unit}</T>
        </View>
      </View>
      {chip ? <View style={s.chip}><T w={700} size={12} color={C.warnText}>{chip}</T></View> : null}
    </View>
  );
}

// 그래프 카드 한 장을 좌우로 넘겨 보는 묶음.
// - 카드 위 이름 탭: 지금 보는 그래프 글자색 + 밑줄, 눌러서 이동
// - 밑줄은 스크롤 위치를 그대로 따라 미끄러짐 (손으로 넘기든 탭을 누르든 같은 움직임)
// - 탭 글자 굵기는 모두 같게 둬서, 선택이 바뀌어도 탭 폭이 변하지 않음
function ChartPager({ pages }) {
  const [w, setW] = useState(0);
  const [index, setIndex] = useState(0);
  const [tabs, setTabs] = useState({}); // 탭별 { x, width }
  const scrollX = useRef(new Animated.Value(0)).current;
  const ref = useRef(null);
  const indexRef = useRef(0);
  const target = useRef(null); // 탭을 눌러 이동 중인 목적지 (지나가는 장에서 선택이 깜빡이지 않게)

  const select = (n) => { indexRef.current = n; setIndex(n); };
  const onScroll = Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
    useNativeDriver: true,
    listener: (e) => {
      if (!w) return;
      const x = e.nativeEvent.contentOffset.x;
      if (target.current != null) {
        if (Math.abs(x - target.current * w) > 2) return; // 아직 이동 중
        target.current = null;
      }
      const n = Math.round(x / w);
      if (n !== indexRef.current) select(n);
    },
  });
  const go = (n) => {
    if (n === indexRef.current) return;
    target.current = n;
    select(n);
    ref.current?.scrollTo({ x: n * w, animated: true });
  };

  // 밑줄: 폭 100짜리 막대를 탭 위치로 옮기고 탭 폭만큼 늘림 (네이티브 애니메이션 가능한 transform만 사용)
  const ready = w > 0 && pages.every((p) => tabs[p.key]);
  const indicator = ready && {
    transform: [
      { translateX: scrollX.interpolate({ inputRange: pages.map((_, i) => i * w), outputRange: pages.map((p) => tabs[p.key].x + tabs[p.key].width / 2 - 50), extrapolate: 'clamp' }) },
      { scaleX: scrollX.interpolate({ inputRange: pages.map((_, i) => i * w), outputRange: pages.map((p) => tabs[p.key].width / 100), extrapolate: 'clamp' }) },
    ],
  };

  return (
    <Card style={{ marginTop: 14, paddingHorizontal: 0, paddingTop: 6, paddingBottom: 14 }}>
      <View style={s.tabs} accessibilityRole="tablist">
        {pages.map((p, i) => {
          const on = i === index;
          return (
            <Pressable
              key={p.key} onPress={() => go(i)} hitSlop={6} style={s.tab}
              onLayout={(e) => { const { x, width } = e.nativeEvent.layout; setTabs((t) => ({ ...t, [p.key]: { x, width } })); }}
              accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={`${p.name} 그래프`}
            >
              <T w={700} size={14.5} color={on ? C.text : '#9aa3b8'}>{p.name}</T>
            </Pressable>
          );
        })}
        {ready && <Animated.View pointerEvents="none" style={[s.tabBar, indicator]} />}
      </View>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        {w > 0 && (
          <Animated.ScrollView
            ref={ref} horizontal pagingEnabled showsHorizontalScrollIndicator={false}
            onScroll={onScroll} scrollEventThrottle={16}
          >
            {pages.map((p) => (
              <View key={p.key} style={{ width: w, paddingHorizontal: 16 }}>
                {p.head}
                {p.chart}
                <View style={s.legend}>{p.legend}</View>
              </View>
            ))}
          </Animated.ScrollView>
        )}
      </View>
    </Card>
  );
}

const GAP_MIN = 25; // 값(10분 간격)이 이보다 오래 비면 기록이 없는 것으로 보고 선을 끊는다
const LANE = 20; // 그래프 아래 줄 하나의 높이

// 이어진 값끼리 묶기: 기록이 없는 시간을 선으로 잇지 않는다
function segments(data) {
  const out = [];
  for (const p of data) {
    const seg = out.at(-1);
    if (seg && p.m - seg.at(-1).m <= GAP_MIN) seg.push(p);
    else out.push([p]);
  }
  return out;
}

// 가까운 알림은 한 점으로 묶고 개수를 적는다. 묶은 점끼리도 겹치지 않게 gap(px) 이상 띄운다
function clusterAlerts(alerts, x, gap = 18) {
  const out = [];
  for (const a of alerts) {
    const last = out.at(-1);
    if (last && x(a.m) - last.cx < gap) last.n += 1;
    else out.push({ id: a.id, cx: x(a.m), n: 1 });
  }
  return out;
}

// height는 그래프만의 높이. 기간·알림 줄은 그 아래에 더해진다
function TrendChart({ id, data, start, end, ticks: tickList, min, max, limit, color, over, height, periods = [], alerts = [], label }) {
  const [W, setW] = useState(0);
  const lanes = [periods.length > 0 && 'periods', alerts.length > 0 && 'alerts'].filter(Boolean);
  const P = { l: 40, r: 8, t: 10, b: 20 };
  const bottom = height - P.b; // 그래프 바닥
  const H = height + lanes.length * LANE + (lanes.length ? 6 : 0);
  const iw = Math.max(1, W - P.l - P.r);
  const x = (m) => P.l + (iw * (m - start)) / (end - start);
  const y = (v) => P.t + (bottom - P.t) * (1 - (Math.min(max, Math.max(min, v)) - min) / (max - min));
  const laneY = (k) => bottom + 6 + (lanes.indexOf(k) + 0.5) * LANE; // 줄의 가운데
  const segs = segments(data);
  const path = (seg) => seg.map((p, i) => `${i ? 'L' : 'M'}${x(p.m).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ');
  const line = segs.map(path).join(' ');
  const area = segs.map((g) => `${path(g)} L${x(g.at(-1).m)} ${bottom} L${x(g[0].m)} ${bottom} Z`).join(' ');
  const last = data[data.length - 1];
  const ticks = tickList ?? [start, 660, 780, end].filter((m) => m >= start && m <= end);

  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: H, marginTop: 6 }} accessible accessibilityLabel={label}>
      {W > 0 && (
        <Svg width={W} height={H}>
          <Defs>
            {/* 기준선 위쪽만 보이게 잘라서 초과 구간을 다른 색으로 덧그림 */}
            <ClipPath id={`over-${id}`}><Rect x={0} y={0} width={W} height={y(limit)} /></ClipPath>
          </Defs>

          {/* 가로 눈금: 바닥 · 기준 · 최대 */}
          {[min, limit, max].map((v) => (
            <G key={v}>
              <Line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} stroke={v === limit ? over : C.border} strokeDasharray={v === limit ? '4 4' : undefined} />
              <SvgText x={P.l - 6} y={y(v) + 4} fontSize={11} fill={v === limit ? over : C.textSub} textAnchor="end" fontFamily={FONT[v === limit ? 700 : 500]}>
                {v.toLocaleString()}
              </SvgText>
            </G>
          ))}

          {/* 값 선: 기본색 → 기준 초과 부분만 경고색으로 덧그림 */}
          <Path d={area} fill={color} opacity={0.08} />
          <Path d={line} fill="none" stroke={color} strokeWidth={2.6} strokeLinejoin="round" strokeLinecap="round" />
          <Path d={line} fill="none" stroke={over} strokeWidth={2.6} strokeLinejoin="round" strokeLinecap="round" clipPath={`url(#over-${id})`} />
          {/* 앞뒤가 빈 값 하나는 선이 안 되므로 점으로 */}
          {segs.filter((g) => g.length === 1).map(([p]) => <Circle key={p.m} cx={x(p.m)} cy={y(p.v)} r={2} fill={p.v >= limit ? over : color} />)}
          {last && <Circle cx={x(last.m)} cy={y(last.v)} r={4} fill="#fff" stroke={last.v >= limit ? over : color} strokeWidth={2.4} />}
          {!last && <SvgText x={P.l + iw / 2} y={bottom - 16} fontSize={13} fill={C.textSub} textAnchor="middle" fontFamily={FONT[500]}>이 시간에는 기록이 없어요</SvgText>}

          {/* 기간 줄: 열려 있던(켜져 있던) 시간만 칠한다 */}
          {periods.length > 0 && (
            <G>
              <SvgText x={P.l - 6} y={laneY('periods') + 4} fontSize={11} fill={C.textSub} textAnchor="end" fontFamily={FONT[500]}>{PERIOD[periods[0].kind].lane}</SvgText>
              <Rect x={P.l} y={laneY('periods') - 4} width={iw} height={8} rx={2} fill="#eef1f7" />
              {periods.map((p) => (
                <Rect key={p.a} x={x(p.a)} y={laneY('periods') - 4} width={Math.max(2, x(p.b) - x(p.a))} height={8} rx={1} fill={PERIOD[p.kind].fg} />
              ))}
            </G>
          )}

          {/* 알림 줄: 하나면 점, 몰려 있으면 개수 */}
          {alerts.length > 0 && (
            <G>
              <SvgText x={P.l - 6} y={laneY('alerts') + 4} fontSize={11} fill={C.textSub} textAnchor="end" fontFamily={FONT[500]}>알림</SvgText>
              {clusterAlerts(alerts, x).map((a) => (
                <G key={a.id}>
                  <Circle cx={a.cx} cy={laneY('alerts')} r={a.n > 1 ? 8 : 4.5} fill={a.n > 1 ? C.warnText : C.warn} />
                  {a.n > 1 && <SvgText x={a.cx} y={laneY('alerts') + 3.8} fontSize={10.5} fill="#fff" textAnchor="middle" fontFamily={FONT[700]}>{a.n}</SvgText>}
                </G>
              ))}
            </G>
          )}

          {/* 시간 축 */}
          {ticks.map((m, i) => (
            <SvgText key={m} x={x(m)} y={H - 4} fontSize={11} fill={C.textSub} fontFamily={FONT[500]}
              textAnchor={i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : 'middle'}>
              {tickList && i === ticks.length - 1 ? '지금' : hm(m)}
            </SvgText>
          ))}
        </Svg>
      )}
    </View>
  );
}

// 사건 한 줄: 시작 아이콘 · 제목 · 시작 시각 · 결과. 누르면 단계(아이콘·제목·설명·시각)가 펼쳐짐
function Episode({ ep, first }) {
  const [open, setOpen] = useState(false);
  const head = KIND[ep.steps[0].kind];
  // 라이브는 끝난 때의 값을 알 수 없어서 '최고' 값과 (알면) 걸린 시간만 보여 준다
  const values = Number.isFinite(ep.to) ? `${ep.metric} ${ep.from.toLocaleString()} → ${ep.to.toLocaleString()} ${ep.unit}`
    : Number.isFinite(ep.from) ? `${ep.metric} 최고 ${ep.from.toLocaleString()} ${ep.unit}` : '';
  const result = ep.done ? [values, ep.minutes != null && duration(ep.minutes)].filter(Boolean).join(' · ') : '대응 중';
  return (
    <View style={!first && s.divider}>
      <PressScale
        scaleTo={0.98} onPress={() => setOpen((v) => !v)} style={s.epRow}
        accessibilityRole="button" accessibilityState={{ expanded: open }}
        accessibilityLabel={`${hm(ep.start)} ${ep.title}. ${result}`} accessibilityHint="눌러서 단계를 펼치거나 접어요"
      >
        <View style={[s.epIcon, { backgroundColor: head.bg }]}><head.Icon size={17} color={head.fg} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={s.rowBetween}>
            <T w={700} size={14.5} numberOfLines={1} style={{ flex: 1 }}>{ep.title}</T>
            <T size={12} color={C.textSub}>{hm(ep.start)}</T>
          </View>
          <View style={[s.valueRow, { alignItems: 'center', gap: 4, marginTop: 2 }]}>
            {ep.done && <Check size={12} color={C.okText} strokeWidth={2.8} />}
            <T w={700} size={12.5} color={ep.done ? C.okText : C.warnText} numberOfLines={1}>{result}</T>
          </View>
        </View>
        {open ? <ChevronDown size={18} color="#9aa3b8" /> : <ChevronRight size={18} color="#9aa3b8" />}
      </PressScale>

      {open && (
        <FadeIn from={-4} duration={250} style={s.steps}>
          {ep.steps.map((st, i) => {
            const k = KIND[st.kind];
            const lastStep = i === ep.steps.length - 1;
            return (
              <View key={st.id} style={s.step} accessible accessibilityLabel={`${hm(st.m)} ${st.title}. ${st.desc ?? ''}`}>
                {!lastStep && <View style={s.stepLine} />}
                <View style={[s.stepIcon, { backgroundColor: k.bg }]}><k.Icon size={14} color={k.fg} /></View>
                <View style={{ flex: 1 }}>
                  <View style={s.rowBetween}>
                    <T w={700} size={13.5}>{st.title}</T>
                    <T size={12} color={C.textSub}>{hm(st.m)}</T>
                  </View>
                  {st.kind !== 'close' && st.desc ? <T size={12.5} color={C.textSub} style={{ marginTop: 1 }}>{st.desc}</T> : null}
                </View>
              </View>
            );
          })}
        </FadeIn>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingBottom: 120 },
  range: { flexDirection: 'row', gap: 4, marginTop: 12, padding: 4, borderRadius: 12, backgroundColor: C.border },
  rangeBtn: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 40, borderRadius: 9 },
  rangeOn: { backgroundColor: '#fff' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  valueRow: { flexDirection: 'row', alignItems: 'baseline' },
  chip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: C.warnBg },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 8, minHeight: 18, alignItems: 'center' },
  tabs: { flexDirection: 'row', gap: 18, paddingHorizontal: 16, marginBottom: 12, borderBottomWidth: 1, borderBottomColor: C.border },
  tab: { paddingTop: 8, paddingBottom: 10 },
  tabBar: { position: 'absolute', left: 0, bottom: -1, width: 100, height: 2.5, borderRadius: 2, backgroundColor: C.primary },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  swatch: { width: 14, height: 8, borderRadius: 3 },
  alertDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: C.warn },
  divider: { borderTopWidth: 1, borderTopColor: C.border },
  epRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  epIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  steps: { paddingLeft: 44, paddingBottom: 10 },
  step: { flexDirection: 'row', gap: 10, paddingVertical: 5 },
  stepLine: { position: 'absolute', left: 12, top: 31, bottom: -5, width: 2, backgroundColor: C.border },
  stepIcon: { width: 26, height: 26, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
