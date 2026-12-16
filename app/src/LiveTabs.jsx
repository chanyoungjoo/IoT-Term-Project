// 라이브 모드의 제어·AirChat·기록 탭: 탭은 시연 모드와 같게 보이고, 내용은 실제로 받은 값만 쓴다.
// 아직 연결되지 않은 기능은 더미로 채우지 않고 안내만 보여 준다.
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RadioTower } from 'lucide-react-native';
import { purifierText } from '../../shared/live';
import { PurifierIcon } from './PurifierIcon';
import { C, LEVEL } from './theme';
import { T, Card, Header, Switch } from './ui';
import WindowCard from './WindowCard';

function Page({ title, sub, children }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView bounces={false} overScrollMode="never" style={{ backgroundColor: C.bg }} contentContainerStyle={[s.page, { paddingTop: insets.top }]}>
      <Header />
      <View style={s.liveRow}>
        <View style={s.badge}><T w={800} size={11} color="#fff">LIVE</T></View>
        {sub ? <T size={13} color={C.textSub}>{sub}</T> : null}
      </View>
      <T w={800} size={26} accessibilityRole="header">{title}</T>
      {children}
    </ScrollView>
  );
}

function Empty({ icon: Icon = RadioTower, title, desc }) {
  return (
    <Card style={s.empty}>
      <Icon size={40} color={C.textSub} />
      <T w={800} size={19} style={s.center}>{title}</T>
      <T size={14} color={C.textSub} style={[s.center, { lineHeight: 21 }]} lineBreakStrategyIOS="hangul-word">{desc}</T>
    </Card>
  );
}

export function LivePending({ title, icon, heading, desc }) {
  return <Page title={title}><Empty icon={icon} title={heading} desc={desc} /></Page>;
}

export function LiveControl({ live }) {
  const v = live.view;
  if (!v) {
    return (
      <Page title="장치 제어">
        <Empty title="데이터 없음" desc={`${live.ageText}\n센서와 엣지 서버(라즈베리파이)가 켜져 있는지 확인해 주세요.`} />
      </Page>
    );
  }
  const p = v.purifier;
  return (
    <Page title="장치 제어" sub={`${v.room.name} · ${live.ageText}`}>
      {live.status === 'stale' && (
        <Card style={[s.gap, { backgroundColor: LEVEL.warn.bg }]}>
          <T w={600} size={14} color={LEVEL.warn.fg}>새 값이 들어오지 않아요. 아래는 마지막으로 받은 값이에요.</T>
        </Card>
      )}
      {/* 실제 명령(cmd) 연결 전이라 눌러도 움직이는 척하지 않도록 버튼을 잠근다 */}
      <View style={s.gap}>
        <WindowCard
          compact locked open={v.window?.open ?? false} online={v.window?.online} missing={!v.window} rec={v.windowRec}
          note="원격 제어는 서버 명령을 연결한 뒤에 열려요"
        />
      </View>
      <Card style={[s.gap, s.purifier]}>
        <View style={[s.iconBox, { backgroundColor: p?.online && p.power ? C.primarySoft : C.bg }]}>
          <PurifierIcon size={24} color={p?.online && p.power ? C.primaryDeep : C.textSub} />
        </View>
        <View style={{ flex: 1 }}>
          <T w={700} size={18}>공기청정기</T>
          <T size={13} color={C.textSub}>{purifierText(p)}</T>
        </View>
        <Switch label="공기청정기 전원" value={Boolean(p?.online && p.power)} disabled />
      </Card>
    </Page>
  );
}

const s = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingBottom: 120 },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, marginBottom: 4 },
  badge: { backgroundColor: '#e03131', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  gap: { marginTop: 12 },
  empty: { marginTop: 16, alignItems: 'center', gap: 10, paddingVertical: 40 },
  center: { textAlign: 'center' },
  purifier: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBox: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
