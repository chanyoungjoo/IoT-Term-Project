// 라이브 모드의 제어·AirChat·기록 탭: 탭은 시연 모드와 같게 보이고, 내용은 실제로 받은 값만 쓴다.
// 아직 연결되지 않은 기능은 더미로 채우지 않고 안내만 보여 준다.
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RadioTower } from 'lucide-react-native';
import { purifierText } from '../../shared/live';
import { control, useControl, useLive } from './api';
import { PressScale } from './motion';
import { PurifierIcon } from './PurifierIcon';
import { C, FONT, LEVEL } from './theme';
import { T, Card, Header, Switch } from './ui';
import WindowCard from './WindowCard';

function Page({ title, sub, children }) {
  const virtual = useLive()?.view?.virtual;
  const insets = useSafeAreaInsets();
  return (
    <ScrollView bounces={false} overScrollMode="never" style={{ backgroundColor: C.bg }} contentContainerStyle={[s.page, { paddingTop: insets.top }]}>
      <Header />
      <View style={s.liveRow}>
        <View style={s.badge}><T w={800} size={11} color="#fff">{virtual ? '가상 센서' : 'LIVE'}</T></View>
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
  const { unlocked, pending, message } = useControl();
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
      {!unlocked && <PasswordCard />}
      {/* 장치가 바뀐 상태를 보고해야 화면도 바뀐다 (shared/control.js) */}
      {(pending || message) && (
        <Card style={s.gap}>
          <T w={600} size={14} color={message && !message.ok ? C.badText : C.text} accessibilityLiveRegion="polite">
            {pending ? '명령을 보내고 장치를 확인하고 있어요' : message.text}
          </T>
        </Card>
      )}
      <View style={s.gap}>
        <WindowCard
          compact locked={!unlocked || !!pending} open={v.window?.open ?? false} online={v.window?.online} missing={!v.window} rec={v.windowRec}
          onSet={(open) => control.send('window', open ? 'open' : 'close')}
          note={unlocked ? '누르면 교실 창문이 바로 움직여요' : '비밀번호를 입력하면 조작할 수 있어요'}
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
        <Switch label="공기청정기 전원" value={Boolean(p?.online && p.power)} disabled={!unlocked || !p?.online || !!pending}
          onValueChange={(on) => control.send('purifier', on ? 'on' : 'off')} />
      </Card>
      <T size={12} color={C.textSub} style={[s.gap, s.center]}>공기청정기를 직접 조작하면 10분 동안 자동 제어가 멈춰요.</T>
    </Page>
  );
}

// 설정 탭: 센서가 고장 났을 때 쓰는 시연용 예비 수단. 값은 라파가 만들어서 웹·앱에 똑같이 보인다 (rule_engine/app.py)
export function VirtualSensorCard({ onPassword }) {
  const { unlocked, pending, message } = useControl();
  const view = useLive()?.view;
  const on = Boolean(view?.virtual);
  return (
    <Card style={[s.gap, { gap: 10 }]}>
      <View style={s.purifier}>
        <View style={{ flex: 1, gap: 2 }}>
          <T w={700} size={16}>가상 센서 (시연용)</T>
          <T size={13} color={C.textSub}>{pending === 'sim' ? '바꾸고 있어요' : on ? '켜짐 · 10분 뒤 저절로 꺼져요' : '꺼짐'}</T>
        </View>
        <Switch label="가상 센서" value={on} disabled={!unlocked || !view || !!pending} onValueChange={(v) => control.send('sim', v ? 'start' : 'stop')} />
      </View>
      <T size={12} color={C.textSub} style={{ lineHeight: 18 }}>센서 대신 가상 값을 보내요. 웹과 앱에 똑같이 보이고, 자동 제어는 실제로 움직여요.</T>
      {message && !message.ok && <T w={600} size={13} color={C.badText} accessibilityLiveRegion="polite">{message.text}</T>}
      {!unlocked && (
        <PressScale onPress={onPassword} style={s.start} accessibilityRole="button" accessibilityLabel="비밀번호 입력하기">
          <T w={800} size={15} color="#fff">비밀번호 입력하기</T>
        </PressScale>
      )}
    </Card>
  );
}

function PasswordCard() {
  const [pw, setPw] = useState('');
  const submit = () => { if (pw) control.unlock(pw); };
  return (
    <Card style={[s.gap, { gap: 10 }]}>
      <T w={700} size={16}>조작 비밀번호</T>
      <TextInput
        value={pw} onChangeText={setPw} onSubmitEditing={submit} secureTextEntry autoCapitalize="none" autoCorrect={false}
        accessibilityLabel="조작 비밀번호" placeholder="행정실에서 받은 비밀번호" placeholderTextColor={C.textSub} style={s.input}
      />
      <PressScale onPress={submit} disabled={!pw} style={[s.start, !pw && { opacity: 0.5 }]} accessibilityRole="button" accessibilityLabel="조작 시작하기">
        <T w={800} size={15} color="#fff">조작 시작하기</T>
      </PressScale>
    </Card>
  );
}

const s = StyleSheet.create({
  input: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: C.border, paddingHorizontal: 14, fontFamily: FONT[500], fontSize: 16, color: C.text },
  start: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: C.primaryDeep },
  page: { paddingHorizontal: 16, paddingBottom: 120 },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, marginBottom: 4 },
  badge: { backgroundColor: '#e03131', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  gap: { marginTop: 12 },
  empty: { marginTop: 16, alignItems: 'center', gap: 10, paddingVertical: 40 },
  center: { textAlign: 'center' },
  purifier: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBox: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
