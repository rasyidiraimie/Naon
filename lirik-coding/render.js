// node render.js [preview t1,t2,...]  -> renders frames, pipes to ffmpeg
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const FPS = 30, DUR = 60.6;
const AUDIO = process.env.AUDIO;
const OUT = process.env.OUT || path.join(__dirname, 'dia_penuh_gaya_coding.mp4');
const SCALE = Number(process.env.SCALE || 1); // 2 = 4K (2160x3840)
const CRF = process.env.CRF || '18';

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: SCALE });
  await page.goto('file://' + path.join(__dirname, 'scene.html'));
  await page.evaluate(() => document.fonts.ready);

  if (process.argv[2] === 'preview') {
    const ts = process.argv[3].split(',').map(Number);
    let last = 0;
    for (const T of ts) {
      // warm the camera by stepping up to T
      for (let t = Math.max(0, T - 3); t <= T; t += 1 / FPS) await page.evaluate(([a, b]) => render(a, b), [t, 1 / FPS]);
      await page.screenshot({ path: path.join(process.argv[4], `p_${T}.jpg`), type: 'jpeg', quality: 85 });
    }
    await browser.close(); return;
  }

  const args = ['-y', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-'];
  if (AUDIO) args.push('-ss', '0', '-t', String(DUR), '-i', AUDIO);
  args.push('-c:v', 'libx264', '-preset', 'slow', '-crf', CRF, '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-r', String(FPS));
  if (AUDIO) args.push('-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '192k',
    '-af', `afade=t=out:st=${DUR - 0.6}:d=0.6`, '-shortest');
  args.push('-movflags', '+faststart', OUT);
  const ff = spawn('ffmpeg', args, { stdio: ['pipe', 'inherit', 'inherit'] });

  const N = Math.round(DUR * FPS);
  for (let i = 0; i < N; i++) {
    const t = i / FPS;
    await page.evaluate(([a, b]) => render(a, b), [t, 1 / FPS]);
    const buf = await page.screenshot({ type: 'jpeg', quality: 100 });
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
    if (i % 150 === 0) console.error(`frame ${i}/${N}`);
  }
  ff.stdin.end();
  await new Promise(r => ff.on('close', r));
  await browser.close();
  console.error('done ->', OUT);
})();
