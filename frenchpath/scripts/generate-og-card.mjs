import { chromium } from '@playwright/test';
import { resolve } from 'node:path';

const OUT_PATH = resolve('static/og-card.png');

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1200px;
    height: 630px;
    background: #f7f3ec;
    color: #1f242c;
    font-family: Georgia, "Times New Roman", serif;
    display: flex;
    position: relative;
    overflow: hidden;
  }
  .frame {
    position: relative;
    width: 100%;
    height: 100%;
    padding: 58px 72px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .border-inner {
    position: absolute;
    inset: 22px;
    border: 1.5px solid #ddd4c6;
    border-radius: 22px;
    pointer-events: none;
  }
  .top-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    position: relative;
    z-index: 2;
  }
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 14px;
  }
  .mark {
    width: 48px;
    height: 48px;
    border-radius: 14px;
    background: #1d4e89;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .brand-name {
    font-size: 28px;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: #1f242c;
  }
  .badge {
    font-family: "Segoe UI", system-ui, sans-serif;
    font-size: 15px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #9e3d21;
    background: #f4e4dc;
    border: 1px solid #e4c2b2;
    padding: 8px 16px;
    border-radius: 999px;
  }
  .hero {
    position: relative;
    z-index: 2;
    max-width: 720px;
  }
  h1 {
    font-size: 62px;
    line-height: 1.08;
    letter-spacing: -0.025em;
    color: #1f242c;
    font-weight: 700;
  }
  h1 .accent {
    color: #1d4e89;
    font-style: italic;
  }
  .lead {
    margin-top: 22px;
    font-family: "Segoe UI", system-ui, sans-serif;
    font-size: 24px;
    line-height: 1.45;
    color: #545b66;
    max-width: 650px;
  }
  .pills {
    display: flex;
    gap: 14px;
    flex-wrap: wrap;
    position: relative;
    z-index: 2;
  }
  .pill {
    font-family: "Segoe UI", system-ui, sans-serif;
    font-size: 16px;
    font-weight: 600;
    color: #1f242c;
    background: #ffffff;
    border: 1px solid #ddd4c6;
    padding: 10px 18px;
    border-radius: 12px;
  }
  .pill strong {
    color: #1d4e89;
  }
  .art {
    position: absolute;
    right: 54px;
    top: 112px;
    width: 340px;
    height: 410px;
    z-index: 1;
  }
</style>
</head>
<body>
  <div class="border-inner"></div>
  <svg class="art" viewBox="0 0 340 410" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="20" y="18" width="300" height="374" rx="150" fill="#efe7da" stroke="#d8ccb8" stroke-width="2"/>
    <circle cx="240" cy="96" r="44" fill="#d97742" opacity="0.22"/>
    <circle cx="240" cy="96" r="24" fill="#b84a2a"/>
    <path d="M58 292 C110 250, 148 312, 200 258 C242 214, 270 236, 294 202" stroke="#1d4e89" stroke-width="6" stroke-linecap="round"/>
    <circle cx="88" cy="272" r="10" fill="#f7f3ec" stroke="#1d4e89" stroke-width="4"/>
    <circle cx="170" cy="284" r="10" fill="#f7f3ec" stroke="#1d4e89" stroke-width="4"/>
    <circle cx="246" cy="232" r="12" fill="#b84a2a" stroke="#f7f3ec" stroke-width="4"/>
    <text x="72" y="348" font-family="Segoe UI, sans-serif" font-size="18" font-weight="700" fill="#1d4e89" letter-spacing="2">A1  ·  A2  ·  B1  ·  B2  ·  C1</text>
  </svg>
  <div class="frame">
    <div class="top-row">
      <div class="brand">
        <div class="mark">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
            <path d="M4 18 L12 5 L20 18" stroke="#f7f3ec" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M7.5 13.5 H16.5" stroke="#e4a988" stroke-width="2.4" stroke-linecap="round"/>
          </svg>
        </div>
        <span class="brand-name">FrenchPath</span>
      </div>
      <span class="badge">Offline-First PWA</span>
    </div>

    <div class="hero">
      <h1>Learn French with <span class="accent">clarity</span>, completely offline.</h1>
      <p class="lead">Structured A1 to C1 lessons with Indian language bridges, FSRS spaced repetition, and DELF/DALF prep. Your data never leaves your device.</p>
    </div>

    <div class="pills">
      <span class="pill"><strong>58</strong> CEFR units</span>
      <span class="pill"><strong>13</strong> Indian languages</span>
      <span class="pill"><strong>Zero</strong> accounts or tracking</span>
      <span class="pill"><strong>Works</strong> in airplane mode</span>
    </div>
  </div>
</body>
</html>`;

const browser = await chromium.launch();
try {
	const page = await browser.newPage({
		viewport: { width: 1200, height: 630 },
		deviceScaleFactor: 1
	});
	await page.setContent(html, { waitUntil: 'load' });
	await page.screenshot({ path: OUT_PATH, type: 'png' });
	console.log(`Wrote ${OUT_PATH}`);
} finally {
	await browser.close();
}
