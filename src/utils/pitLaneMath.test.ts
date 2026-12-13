import test from 'node:test';
import assert from 'node:assert/strict';
import { CIRCUITS } from './circuits';
import { compileTrack, sampleTrackAt } from './circuitMath';
import {
  compilePitLane,
  computePitExitProgress,
  createInitialRivalStates,
  didCrossTrackPoint,
  forwardTrackDelta,
  nextStrategyCompound,
  samplePitLaneAt,
  stepRivalCar,
} from './pitLaneMath';

test('compilePitLane anchors seamlessly to track pitEntryT and pitExitT on all circuits', () => {
  for (const id of ['suzuka', 'monza', 'monaco', 'silverstone'] as const) {
    const circuit = CIRCUITS[id];
    const track = compileTrack(circuit.controlPoints, 320);
    const pitLane = compilePitLane(circuit, track, 80);

    const trackEntry = sampleTrackAt(track, circuit.pitEntryT);
    const trackExit = sampleTrackAt(track, circuit.pitExitT);
    const pitStart = samplePitLaneAt(pitLane, 0);
    const pitEnd = samplePitLaneAt(pitLane, 1);

    assert.ok(
      Math.hypot(trackEntry.x - pitStart.x, trackEntry.y - pitStart.y) < 1e-4,
      `${id} pit start must match track pitEntryT seamlessly`
    );
    assert.ok(
      Math.hypot(trackExit.x - pitEnd.x, trackExit.y - pitEnd.y) < 1e-4,
      `${id} pit end must match track pitExitT seamlessly`
    );
  }
});

test('forwardTrackDelta and didCrossTrackPoint handle wrap-around cleanly', () => {
  assert.ok(Math.abs(forwardTrackDelta(0.85, 0.915) - 0.065) < 1e-6);
  assert.ok(Math.abs(forwardTrackDelta(0.95, 0.915) - 0.965) < 1e-6);

  assert.equal(didCrossTrackPoint(0.90, 0.92, 0.915), true);
  assert.equal(didCrossTrackPoint(0.80, 0.85, 0.915), false);
  assert.equal(didCrossTrackPoint(0.98, 1.03, 0.01), true);
});

test('computePitExitProgress advances lap cleanly when pit spans start/finish line', () => {
  const exitProg = computePitExitProgress(1.915, 0.915, 0.055);
  assert.ok(Math.abs(exitProg - 2.055) < 1e-6);
});

test('stepRivalCar completes full realistic pit stop cycle and swaps tire compound', () => {
  const circuit = CIRCUITS.suzuka;
  const track = compileTrack(circuit.controlPoints, 320);
  const rivals = createInitialRivalStates();
  const lec = rivals[1]; // starts on soft, first pit window ~0.72
  assert.equal(lec.compound, 'soft');

  const visitedStages = new Set<string>([lec.pitStage]);
  let sawEntryEvent = false;
  let sawExitEvent = false;

  // Simulate 160 seconds in 0.1s increments
  for (let i = 0; i < 1600; i++) {
    const res = stepRivalCar({
      rival: lec,
      rivalPaceFactor: 0.995,
      playerProgress: lec.progress,
      playerInPit: false,
      circuit,
      track,
      dt: 0.1,
      motionFactor: 1,
      allowNewPitCalls: true,
    });
    visitedStages.add(lec.pitStage);
    if (res.eventMessage?.includes('ピットレーンへ進入')) sawEntryEvent = true;
    if (res.eventMessage?.includes('ピット作業完了')) sawExitEvent = true;
    if (lec.pitStopsDone >= 1 && lec.pitStage === 'on_track') break;
  }

  assert.equal(visitedStages.has('in_lap'), true);
  assert.equal(visitedStages.has('entering_pit'), true);
  assert.equal(visitedStages.has('in_box'), true);
  assert.equal(visitedStages.has('exiting_pit'), true);
  assert.equal(lec.pitStopsDone, 1);
  assert.equal(lec.compound, nextStrategyCompound('soft'));
  assert.equal(sawEntryEvent, true);
  assert.equal(sawExitEvent, true);
});
