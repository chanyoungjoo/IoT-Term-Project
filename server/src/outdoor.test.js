// outdoor.js 자가 검사: node --test src/outdoor.test.js (공공 API는 가짜 fetch로 대체, 네트워크 안 씀)
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.DATA_GO_KR_KEY = 'SECRET+KEY/==';
process.env.AIRKOREA_STATION = '종로구';
process.env.KMA_NX = '60';
process.env.KMA_NY = '127';
const { toNum, parseAirkoreaTime, kstBase, getOutdoor } = await import('./outdoor.js');

test('숫자 변환', () => {
  assert.equal(toNum('3'), 3);
  assert.equal(toNum('3.7'), 3.7);
  assert.equal(toNum('-'), null);
  assert.equal(toNum('통신장애'), null);
  assert.equal(toNum(null), null);
});

test('에어코리아 24시 → 다음 날 00시 (KST)', () => {
  assert.equal(parseAirkoreaTime('2026-12-10 24:00').toISOString(), '2026-12-10T15:00:00.000Z'); // = 12-11 00:00 KST
  assert.equal(parseAirkoreaTime('2026-12-31 24:00').toISOString(), '2026-12-31T15:00:00.000Z');
  assert.equal(parseAirkoreaTime('엉터리'), null);
});

test('기상청 base는 KST 정시 (UTC 날짜가 달라도)', () => {
  const utc = new Date('2026-12-10T15:30:00Z'); // KST 12-11 00:30
  assert.deepEqual(kstBase(utc), { base_date: '20261211', base_time: '0000' });
  assert.deepEqual(kstBase(utc, 1), { base_date: '20261210', base_time: '2300' });
});

test('응답 조립: Flag 처리, 기상청 1시간 전 재시도, 키 미노출', async () => {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    const u = new URL(url);
    if (u.pathname.includes('Arpltn')) {
      return Response.json({ response: { header: { resultCode: '00' }, body: { items: [
        { pm25Value: '3', pm25Flag: null, pm10Value: '-', pm10Flag: '통신장애', dataTime: '2026-12-10 10:00' },
      ] } } });
    }
    // 첫 기상청 호출은 "데이터 없음"(03), 두 번째에 값
    if (calls.filter((c) => c.includes('UltraSrt')).length === 1) {
      return Response.json({ response: { header: { resultCode: '03', resultMsg: 'NO_DATA' } } });
    }
    const item = [['PTY', '1'], ['REH', '92'], ['RN1', '1'], ['T1H', '3.7'], ['VEC', '65'], ['WSD', '3.9']]
      .map(([category, obsrValue]) => ({ category, obsrValue }));
    return Response.json({ response: { header: { resultCode: '00' }, body: { items: { item } } } });
  };
  const r = await getOutdoor();
  assert.equal(r.api.pm25, 3);
  assert.equal(r.api.pm10, null);
  assert.equal(r.api.pm10Flag, '통신장애');
  assert.equal(r.api.station, '종로구');
  assert.equal(r.api.measuredAt, '2026-12-10T01:00:00.000Z');
  assert.ok(Number.isInteger(r.api.ageMinutes));
  assert.deepEqual({ ...r.weather, observedAt: undefined }, {
    temperature: 3.7, humidity: 92, windSpeed: 3.9, windDir: 65, rain1h: 1, rainType: 1, observedAt: undefined,
  });
  assert.equal(r.stale, false);
  assert.equal(calls.length, 3);
  // 키는 URL 인코딩되어 전달되고, 응답에는 없다
  assert.ok(calls[0].includes('serviceKey=SECRET%2BKEY%2F%3D%3D'));
  assert.ok(!JSON.stringify(r).includes('SECRET'));
  // 캐시: 다시 불러도 fetch 안 함
  await getOutdoor();
  assert.equal(calls.length, 3);
});
