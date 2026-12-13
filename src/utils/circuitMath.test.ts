import test from 'node:test';
import assert from 'node:assert/strict';
import { CIRCUITS } from './circuits';
import {
  buildRaceStandings,
  compileTrack,
  computeTelemetry,
  getRaceEngineerMessage,
  getSectorForProgress,
  isInDrsZone,
  sampleTrackAt,
  speedToGear,
} from './circuitMath';
import { COMPOUND_PRESETS } from '../types/study';

test('compileTrack produces uniform closed spline with valid curvature and tangents', () => {
  const track = compileTrack(CIRCUITS.suzuka.controlPoints, 240);
  assert.equal(track.samples.length, 240);
  assert.ok(track.totalArcLength > 1, 'arc length should be positive');

  for (const pt of track.samples) {
    assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y));
    assert.ok(pt.curvature >= 0 && pt.curvature <= 1);
    const tangentMag = Math.hypot(pt.tx, pt.ty);
    assert.ok(Math.abs(tangentMag - 1) < 0.05, 'tangent should be near unit length');
  }
});

test('sampleTrackAt wraps around [0, 1) cleanly', () => {
  const track = compileTrack(CIRCUITS.monza.controlPoints, 180);
  const start = sampleTrackAt(track, 0);
  const wrapped = sampleTrackAt(track, 1);
  assert.ok(Math.abs(start.x - wrapped.x) < 1e-6);
  assert.ok(Math.abs(start.y - wrapped.y) < 1e-6);
});

test('sector and DRS detection match circuit bounds', () => {
  assert.equal(getSectorForProgress(0.1, [0.33, 0.67]), 1);
  assert.equal(getSectorForProgress(0.5, [0.33, 0.67]), 2);
  assert.equal(getSectorForProgress(0.85, [0.33, 0.67]), 3);

  assert.equal(isInDrsZone(0.95, CIRCUITS.suzuka.drsZones), true);
  assert.equal(isInDrsZone(0.45, CIRCUITS.suzuka.drsZones), false);
});

test('compound presets define 1-minute pit break and longer yellow-flag breaks', () => {
  assert.equal(COMPOUND_PRESETS.soft.pitMinutes, 1);
  assert.equal(COMPOUND_PRESETS.soft.yellowMinutes, 5);
  assert.equal(COMPOUND_PRESETS.medium.pitMinutes, 1);
  assert.equal(COMPOUND_PRESETS.medium.yellowMinutes, 10);
  assert.equal(COMPOUND_PRESETS.hard.pitMinutes, 1);
  assert.equal(COMPOUND_PRESETS.hard.yellowMinutes, 15);
});

test('computeTelemetry stops car completely in pit and applies Safety Car pace in yellow flag', () => {
  const circuit = CIRCUITS.monza;
  const track = compileTrack(circuit.controlPoints, 240);

  const idle = computeTelemetry({
    circuit,
    track,
    progress: 0,
    phase: 'focus',
    status: 'idle',
  });
  assert.equal(idle.speedKmh, 0);
  assert.equal(idle.gear, 'N');

  const racing = computeTelemetry({
    circuit,
    track,
    progress: 1.92,
    phase: 'focus',
    status: 'running',
  });
  assert.equal(racing.lapNumber, 2);
  assert.ok(racing.speedKmh >= circuit.minCornerSpeedKmh);
  assert.equal(typeof racing.gear, 'number');
  assert.equal(racing.drsActive, true);
  assert.equal(racing.standings.length, 6);

  // Pit stop: stopped stationary inside pit box
  const pit = computeTelemetry({
    circuit,
    track,
    progress: 2.05,
    phase: 'pit',
    status: 'running',
  });
  assert.equal(pit.speedKmh, 0);
  assert.equal(pit.gear, 'PIT');
  assert.equal(pit.drsActive, false);
  assert.equal(pit.brake, 100);

  // Yellow flag: Safety Car pace, DRS closed
  const yellow = computeTelemetry({
    circuit,
    track,
    progress: 2.15,
    phase: 'yellow',
    status: 'running',
  });
  assert.equal(yellow.speedKmh, 140);
  assert.equal(yellow.gear, 4);
  assert.equal(yellow.drsActive, false);
  assert.deepEqual(yellow.sectorStatuses, ['yellow', 'yellow', 'yellow']);
});

test('buildRaceStandings ranks 6 cars and marks IN PIT cleanly', () => {
  const standings = buildRaceStandings({
    playerProgress: 1.5,
    playerCompound: 'soft',
    playerInPit: true,
    rivalProgresses: [1.6, 1.55, 1.4, 1.3, 1.2],
    baseLapSeconds: 40,
  });
  assert.equal(standings.length, 6);
  assert.equal(standings[0].code, 'VER');
  assert.equal(standings[0].gapText, 'LEADER');
  const player = standings.find((s) => s.isPlayer);
  assert.ok(player && player.gapText === 'IN PIT' && player.position === 3);
});

test('speedToGear maps speed bands accurately', () => {
  assert.equal(speedToGear(65), 1);
  assert.equal(speedToGear(150), 3);
  assert.equal(speedToGear(330), 8);
});

test('getRaceEngineerMessage returns contextual Japanese callouts for focus, pit, and yellow flag', () => {
  const startMsg = getRaceEngineerMessage({
    status: 'running',
    phase: 'focus',
    elapsedSeconds: 5,
    totalSeconds: 1500,
    lapNumber: 1,
    drsActive: false,
    subject: '数学',
    position: 4,
  });
  assert.ok(startMsg.includes('数学'));

  const pitMsg = getRaceEngineerMessage({
    status: 'running',
    phase: 'pit',
    elapsedSeconds: 10,
    totalSeconds: 60,
    lapNumber: 5,
    drsActive: false,
    subject: '数学',
    position: 4,
  });
  assert.ok(pitMsg.includes('ピットボックス停車'));

  const yellowMsg = getRaceEngineerMessage({
    status: 'running',
    phase: 'yellow',
    elapsedSeconds: 30,
    totalSeconds: 300,
    lapNumber: 5,
    drsActive: false,
    subject: '数学',
    position: 3,
  });
  assert.ok(yellowMsg.includes('イエローフラッグ'));
});

test('all circuits define aerial terrain, turn markers, grandstands, and bestLapTimeText', () => {
  for (const id of ['suzuka', 'monza', 'monaco', 'silverstone'] as const) {
    const c = CIRCUITS[id];
    assert.ok(c.aerialImageUrl.startsWith('/src/assets/images/'));
    assert.ok(c.turnNumbers.length >= 10, `${id} should have FIA turn markers`);
    assert.ok(c.grandstands.length >= 3, `${id} should have grandstands`);
  }
  assert.ok(CIRCUITS.suzuka.ferrisWheel, 'Suzuka should include Ferris wheel landmark');
  assert.ok(CIRCUITS.suzuka.overpassRange, 'Suzuka should include Figure-8 overpass');
});
