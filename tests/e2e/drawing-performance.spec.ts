import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';

const execute = promisify(execFile);
test('dense three-second strokes avoid repeated long tasks at fourfold CPU slowdown', async ({}, info) => {
  test.setTimeout(90000);
  // Fixed sample, each in a fresh browser. Record every run before making
  // assertions so an intermittent failure retains the other measurements.
  const reports = [];
  for (let run = 1; run <= 5; run++) {
    const output = info.outputPath(`drawing-browser-metrics-${run}.json`);
    await execute(process.execPath, ['scripts/measure-catchmind-browser.mjs', '--url', 'http://localhost:8788', '--output', output]);
    await info.attach(`fourfold-cpu-drawing-and-fill-${run}`, { path: output, contentType: 'application/json' });
    reports.push(JSON.parse(await readFile(output, 'utf8')));
  }

  for (const [index, report] of reports.entries()) {
    await test.step(`stroke ${index + 1} in Chromium ${report.browser}`, async () => {
      const { stroke, fill } = report;
      expect(report.cpuThrottle).toBe(4);
      expect(report.inputProtocol).toBe('coalesced');
      expect(stroke.sentPointerMoves).toBe(180);
      expect(stroke.sampledPoints).toBe(1440);
      expect(stroke.eventBatchDurations).toHaveLength(180);
      expect(Math.max(...stroke.eventBatchDurations)).toBeLessThan(50);
      for (const frame of stroke.longFrames) {
        const scriptMs = frame.scripts.reduce((total: number, script: { duration: number }) => total + script.duration, 0);
        expect(scriptMs, JSON.stringify(frame)).toBeLessThan(50);
      }
      expect(stroke.canvasCalls.getImageData).toBe(0);
      expect(stroke.canvasCalls.putImageData).toBe(0);
      expect(stroke.canvasCalls.createImageBitmap).toBe(1);
      // One curve per sample plus pointerup. The release point and the
      // final short cap are painted after the 180 frame batches.
      expect(stroke.canvasCalls.quadraticCurveTo).toBe(1441);
      expect(stroke.canvasCalls.stroke).toBe(182);
      expect(stroke.canvasCalls.drawImage).toBe(1);
      expect(fill.dimensions).toEqual([640, 640]);
      expect(fill.samplesMs).toHaveLength(5);
      expect(fill.maximumMs).toBeLessThan(100);
      expect(report.apiCalls).toEqual([]);
    });
  }
  // Browser-wide stalls can cluster in a single throttled process even when
  // the callbacks are short. The median stroke must still have zero long
  // tasks. A slow input batch or frame script above fails on any run.
  const counts = reports.map(report => report.stroke.longTasks.length).sort((a, b) => a - b);
  expect(counts[2], JSON.stringify(counts)).toBe(0);
});
