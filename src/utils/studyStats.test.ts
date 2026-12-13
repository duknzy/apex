import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLast7DaysSeries,
  computeCircuitMastery,
  computeGoalProgress,
  computeStudyStreak,
  computeSubjectBreakdown,
  computeTodayMinutes,
  createInitialSeedData,
  estimateRaceMetricsForMinutes,
  formatDurationJa,
  formatTimerSeconds,
  validateGoalInput,
  validateSessionInput,
} from './studyStats';

test('formatTimerSeconds and formatDurationJa format reliably', () => {
  assert.equal(formatTimerSeconds(1500), '25:00');
  assert.equal(formatTimerSeconds(65), '01:05');
  assert.equal(formatTimerSeconds(-5), '00:00');

  assert.equal(formatDurationJa(45), '45分');
  assert.equal(formatDurationJa(120), '2時間');
  assert.equal(formatDurationJa(135), '2時間15分');
});

test('seed data aggregates today, streak, 7-day series, subject breakdown, and circuit mastery', () => {
  const ref = new Date(2026, 11, 12, 12, 0, 0);
  const { sessions, goals } = createInitialSeedData(ref);

  assert.equal(computeTodayMinutes(sessions, ref), 50);
  assert.equal(computeStudyStreak(sessions, ref), 5);

  const series = buildLast7DaysSeries(sessions, ref);
  assert.equal(series.length, 7);
  assert.equal(series[6].minutes, 50);
  assert.equal(series[5].minutes, 75);

  const subjects = computeSubjectBreakdown(sessions);
  assert.equal(subjects[0].subject, '数学');
  assert.equal(subjects[0].minutes, 140);

  const mastery = computeCircuitMastery(sessions);
  assert.equal(mastery.length, 4);
  const suzuka = mastery.find((c) => c.circuit === 'suzuka');
  assert.ok(suzuka && suzuka.minutes === 140);

  const goalProg = computeGoalProgress(goals[0], sessions);
  assert.equal(goalProg.loggedMinutes, 140);
  assert.equal(goalProg.totalMinutes, 560);
  assert.equal(goalProg.percent, 47);
});

test('validateSessionInput enforces blueprint schema boundaries', () => {
  const badSubject = validateSessionInput({
    subject: '   ',
    memo: 'test',
    durationMinutes: 25,
    rating: 4,
    circuit: 'suzuka',
    compound: 'soft',
  });
  assert.equal(badSubject.ok, false);

  const badDuration = validateSessionInput({
    subject: '数学',
    memo: 'ok',
    durationMinutes: 0,
    rating: 4,
    circuit: 'suzuka',
    compound: 'soft',
  });
  assert.equal(badDuration.ok, false);

  const valid = validateSessionInput({
    subject: '数学',
    memo: 'a'.repeat(250),
    durationMinutes: 30,
    rating: 5,
    circuit: 'suzuka',
    compound: 'soft',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.sanitized.memo.length, 200);
  }
});

test('validateGoalInput enforces target bounds and required title', () => {
  assert.equal(
    validateGoalInput({ title: '', subject: '英語', targetHours: 10 }).ok,
    false
  );
  assert.equal(
    validateGoalInput({ title: 'TOEIC', subject: '英語', targetHours: 0.1 }).ok,
    false
  );
  const okRes = validateGoalInput({ title: 'TOEIC 850', subject: '英語', targetHours: 20 });
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.sanitized.targetMinutes, 1200);
  }
});

test('estimateRaceMetricsForMinutes scales proportionally with duration', () => {
  const est = estimateRaceMetricsForMinutes('suzuka', 30);
  assert.ok(est.laps >= 35);
  assert.ok(est.distanceKm > 200);
});
