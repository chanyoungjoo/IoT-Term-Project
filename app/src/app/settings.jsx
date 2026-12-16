import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronRight, LogOut } from 'lucide-react-native';
import { useScrollTop } from '../useScrollTop';
import Constants from 'expo-constants';
import { THRESHOLDS } from '../../../shared/rules';
import { currentTeacher, getRoom, school, setDataMode, useDataMode } from '../api';
import { VirtualSensorCard } from '../LiveTabs';
import { useAppState } from '../store';
import { C } from '../theme';
import { T, Card, Header, Segmented } from '../ui';
import { FadeIn, PressScale } from '../motion';

const fmt = (n) => n.toLocaleString('ko-KR');

export default function Settings() {
  const scrollRef = useScrollTop(); // 탭에 들어올 때 항상 맨 위부터
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { roomId, setRoomId, logout } = useAppState();
  const homeRoom = getRoom(currentTeacher.defaultRoomId);
  const mode = useDataMode();

  const limits = [
    ['실내 PM2.5', `${THRESHOLDS.indoorPm25Bad}㎍/㎥ 이상이면 나쁨`],
    ['CO₂', `${fmt(THRESHOLDS.co2High)}ppm 이상이면 환기`],
    ['실외 PM2.5', `${THRESHOLDS.outdoorPm25Bad}㎍/㎥ 이상이면 나쁨`],
  ];
  const account = [
    ['이름', `${currentTeacher.name} 선생님`],
    ['소속', school.name],
    ['앱 버전', Constants.expoConfig?.version ?? '-'],
  ];

  return (
    <ScrollView ref={scrollRef} bounces={false} overScrollMode="never" style={{ backgroundColor: C.bg }} contentContainerStyle={[s.page, { paddingTop: insets.top }]}>
      <Header />
      <T w={800} size={26} style={{ marginTop: 8 }} accessibilityRole="header">설정</T>

      <FadeIn delay={60}><Card style={[s.profile, { marginTop: 16 }]}>
        <View style={s.avatar}><T w={800} size={20} color={C.primaryDeep}>{currentTeacher.name[0]}</T></View>
        <View style={{ flex: 1 }}>
          <T w={700} size={18}>{currentTeacher.name} 선생님</T>
          <T size={13} color={C.textSub}>{school.name}, {homeRoom.name} 담임</T>
        </View>
      </Card></FadeIn>

      {/* 데이터 모드 전환: 시연 데이터(더미) ↔ 실제 센서(라이브). 한 화면에 둘이 섞이지 않는다 */}
      <FadeIn delay={100}><Card style={[s.section, { gap: 10, paddingBottom: 16 }]}>
        <T w={600} size={13} color={C.textSub}>데이터</T>
        <Segmented label="데이터 모드" value={mode} onChange={setDataMode}
          options={[{ value: 'dummy', label: '시연 데이터' }, { value: 'live', label: '실제 센서' }]} />
        <T size={12} color={C.textSub} style={{ lineHeight: 18 }}>
          {mode === 'live'
            ? '미니어처 교실의 실제 센서값만 보여요. AirChat 규칙과 기록은 아직 연결 전이에요.'
            : '발표·개발용 시연 데이터예요. 실제 센서값이 아니에요.'}
        </T>
      </Card></FadeIn>

      {mode === 'live' && <FadeIn delay={130}><VirtualSensorCard onPassword={() => router.navigate('/control')} /></FadeIn>}

      {mode === 'dummy' && <FadeIn delay={130}><Card style={s.section}>
        <T w={600} size={13} color={C.textSub}>내 교실 관리</T>
        {currentTeacher.roomIds.map((id, i) => {
          const r = getRoom(id);
          const selected = id === roomId;
          return (
            <PressScale
              key={id} scaleTo={0.98} style={[s.row, i < currentTeacher.roomIds.length - 1 && s.divider]}
              onPress={() => { setRoomId(id); router.navigate('/'); }}
              accessibilityRole="button" accessibilityState={{ selected }}
              accessibilityLabel={`${r.name}${selected ? ', 지금 보는 교실' : ''}`} accessibilityHint="홈에서 이 교실을 보여 줘요"
            >
              <View style={{ flex: 1 }}>
                <T w={700} size={16}>{r.name}</T>
                <T size={13} color={C.textSub}>{r.floor === 's' ? '특별실' : `${school.building} ${r.floor}층`}, 센서 1대, 공기청정기 1대</T>
              </View>
              {id === currentTeacher.defaultRoomId && (
                <View style={s.badge}><T w={700} size={12} color={C.primaryDeep}>기본 교실</T></View>
              )}
              <ChevronRight size={18} color={C.textSub} />
            </PressScale>
          );
        })}
      </Card></FadeIn>}

      <FadeIn delay={200}><Card style={s.section}>
        <T w={600} size={13} color={C.textSub}>알림 기준값</T>
        {limits.map(([k, v]) => (
          <View key={k} style={[s.row, s.divider]}>
            <T size={15} style={{ flex: 1 }}>{k}</T>
            <T w={700} size={15}>{v}</T>
          </View>
        ))}
        <T size={12} color={C.textSub} style={{ marginTop: 10, lineHeight: 18 }}>
          기준값은 학교 행정실에서 정해요. 바꾸려면 행정실에 문의해 주세요.
        </T>
      </Card></FadeIn>

      <FadeIn delay={270}><Card style={s.section}>
        <T w={600} size={13} color={C.textSub}>계정</T>
        {account.map(([k, v], i) => (
          <View key={k} style={[s.row, i < account.length - 1 && s.divider]}>
            <T size={15} style={{ flex: 1 }}>{k}</T>
            <T size={15} color={C.textSub}>{v}</T>
          </View>
        ))}
      </Card></FadeIn>

      {/* 로그아웃: 로그인 화면으로 돌아감 */}
      <FadeIn delay={330}>
        <PressScale onPress={logout} scaleTo={0.98} style={s.logout} accessibilityRole="button" accessibilityLabel="로그아웃">
          <LogOut size={18} color={C.badText} />
          <T w={700} size={15} color={C.badText}>로그아웃</T>
        </PressScale>
      </FadeIn>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingBottom: 120 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' },
  section: { marginTop: 12, paddingBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, minHeight: 48 },
  divider: { borderBottomWidth: 1, borderBottomColor: C.border },
  logout: { marginTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 15, borderRadius: 20, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border },
  badge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 8, backgroundColor: C.primarySoft },
});
