// Kurs referensi statis (basis 1 USD) dan daftar satuan yang dikenali.
const CURRENCY_RATES = Object.freeze({
  IDR: 16200,
  USD: 1,
  EUR: 0.92,
  JPY: 150,
  SGD: 1.34,
});
const TEMPERATURE_UNITS = Object.freeze(['Celsius', 'Fahrenheit', 'Kelvin']);

// Pembantu respons JSON sesuai kontrak API.
function jsonResponse(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
  });
}

function errorResponse(message, status) {
  return jsonResponse({ ok: false, error: message }, status);
}

function round2(value) {
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

// Normalisasi unit agar alias seperti "c" atau "usd" tetap diterima.
function normalizeUnit(value, type) {
  if (typeof value !== 'string') return null;
  const key = value.trim().toLowerCase();
  if (type === 'currency') {
    return Object.keys(CURRENCY_RATES).find((unit) => unit.toLowerCase() === key) || null;
  }
  const aliases = { c: 'Celsius', f: 'Fahrenheit', k: 'Kelvin' };
  if (aliases[key]) return aliases[key];
  return TEMPERATURE_UNITS.find((unit) => unit.toLowerCase() === key) || null;
}

// Semua konversi suhu lewat Celsius sebagai perantara.
function toCelsius(amount, unit) {
  if (unit === 'Celsius') return amount;
  if (unit === 'Fahrenheit') return ((amount - 32) * 5) / 9;
  return amount - 273.15;
}

function fromCelsius(celsius, unit) {
  if (unit === 'Celsius') return celsius;
  if (unit === 'Fahrenheit') return (celsius * 9) / 5 + 32;
  return celsius + 273.15;
}

// Validasi + komputasi dilakukan di Worker, bukan di browser.
async function handleConvert(request, startedAt) {
  let payload;
  try {
    payload = await request.json();
  } catch {
    return errorResponse('Body JSON tidak valid.', 400);
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return errorResponse('Body JSON harus berupa objek.', 400);
  }

  const { type, amount, from, to } = payload;
  if (type !== 'currency' && type !== 'temperature') {
    return errorResponse('Parameter "type" harus "currency" atau "temperature".', 400);
  }
  if (typeof amount !== 'number' || !Number.isFinite(amount)) {
    return errorResponse('Parameter "amount" harus berupa angka yang valid.', 400);
  }

  const fromUnit = normalizeUnit(from, type);
  const toUnit = normalizeUnit(to, type);
  if (!fromUnit || !toUnit) {
    return errorResponse(
      type === 'currency'
        ? 'Mata uang tidak dikenali. Gunakan IDR, USD, EUR, JPY, atau SGD.'
        : 'Satuan suhu tidak dikenali. Gunakan Celsius, Fahrenheit, atau Kelvin.',
      400
    );
  }

  let result;
  let formula;
  if (type === 'currency') {
    if (amount < 0) {
      return errorResponse('Nominal mata uang tidak boleh negatif.', 400);
    }
    result = (amount / CURRENCY_RATES[fromUnit]) * CURRENCY_RATES[toUnit];
    formula =
      'amount / ' + CURRENCY_RATES[fromUnit] + ' * ' + CURRENCY_RATES[toUnit] +
      ' (basis: 1 USD = ' + CURRENCY_RATES.IDR + ' IDR)';
  } else {
    const celsius = toCelsius(amount, fromUnit);
    if (celsius < -273.15) {
      return errorResponse('Suhu tidak boleh di bawah nol mutlak (-273,15 °C).', 400);
    }
    result = fromCelsius(celsius, toUnit);
    formula =
      fromUnit === 'Celsius'
        ? 'Celsius → ' + toUnit
        : fromUnit + ' → Celsius → ' + toUnit;
  }

  return jsonResponse(
    {
      ok: true,
      type,
      from: fromUnit,
      to: toUnit,
      amount,
      result: round2(result),
      formula,
      meta: {
        servedBy: 'Cloudflare Workers',
        edgeLocation: request.cf?.colo || 'local/unknown',
        processingMs: round2(performance.now() - startedAt),
      },
    },
    200
  );
}

// Tampilan disimpan sebagai template literal; JS browser sengaja memakai
// concatenation (bukan backtick / ${}) agar tidak bentrok dengan template ini.
const HTML = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>edge-convert — Edisi Natal</title>
  <style>
    :root {
      color-scheme: dark;
      --night: #061425;
      --cranberry: #b4233f;
      --cranberry-light: #e24d63;
      --gold: #f2c879;
      --gold-light: #ffe9b5;
      --snow: #f8fbff;
      --text: #f7f8fb;
      --muted: #bdcbd4;
      --line: rgba(255, 255, 255, .16);
      --danger: #ff9a90;
      --danger-bg: rgba(129, 30, 46, .55);
      --shadow: 0 26px 70px rgba(0, 0, 0, .45);
    }
    * { box-sizing: border-box; }
    html, body { min-height: 100%; }
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 56px 16px 28px;
      overflow-x: hidden;
      color: var(--text);
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
      background:
        radial-gradient(circle at 12% 8%, rgba(47, 126, 118, .40), transparent 42%),
        radial-gradient(circle at 88% 4%, rgba(180, 35, 63, .28), transparent 38%),
        linear-gradient(160deg, #061425 0%, #0a2c34 52%, #12423b 100%);
    }
    body::before {
      content: '';
      position: fixed;
      inset: 0;
      pointer-events: none;
      opacity: .12;
      background-image: radial-gradient(rgba(255, 255, 255, .55) 1px, transparent 1px);
      background-size: 110px 90px;
    }

    /* Salju: ringan, tidak menghalangi klik. */
    .snow-layer {
      position: fixed;
      inset: 0;
      z-index: 6;
      overflow: hidden;
      pointer-events: none;
      transition: opacity .4s ease;
    }
    .snow-off .snow-layer { opacity: 0; }
    .flake {
      position: absolute;
      top: 0;
      width: var(--size);
      height: var(--size);
      border-radius: 50%;
      background: rgba(255, 255, 255, .9);
      box-shadow: 0 0 8px rgba(255, 255, 255, .45);
      opacity: 0;
      animation: fall var(--dur) linear var(--delay) infinite;
    }
    @keyframes fall {
      0% { opacity: 0; transform: translate3d(0, -12vh, 0); }
      12% { opacity: .85; }
      88% { opacity: .85; }
      100% { opacity: 0; transform: translate3d(var(--drift), 112vh, 0); }
    }

    /* Garland lampu natal di bagian atas halaman. */
    .garland { position: fixed; top: 0; left: 0; right: 0; height: 40px; z-index: 7; pointer-events: none; }
    .wire {
      position: absolute;
      top: -2px;
      left: -2%;
      width: 104%;
      height: 30px;
      border-top: 2px solid rgba(242, 200, 121, .35);
      border-radius: 0 0 50% 50%;
    }
    .bulb {
      position: absolute;
      top: 18px;
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: var(--bulb);
      box-shadow: 0 0 12px 2px var(--bulb);
      animation: twinkle 1.5s ease-in-out infinite alternate;
    }
    @keyframes twinkle {
      from { opacity: .3; transform: scale(.7); }
      to { opacity: 1; transform: scale(1.25); }
    }

    .stage { position: relative; z-index: 2; width: 100%; max-width: 560px; }
    .card {
      position: relative;
      width: 100%;
      padding: 30px;
      border-radius: 26px;
      border: 1px solid rgba(255, 255, 255, .24);
      background: linear-gradient(155deg, rgba(255, 255, 255, .14), rgba(255, 255, 255, .045));
      box-shadow: var(--shadow), inset 0 1px 0 rgba(255, 255, 255, .2);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
    }
    .card::before {
      content: '';
      position: absolute;
      inset: 10px;
      border: 1px dashed rgba(242, 200, 121, .2);
      border-radius: 19px;
      pointer-events: none;
    }
    .card-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .badge {
      padding: 5px 10px;
      border: 1px solid rgba(242, 200, 121, .35);
      border-radius: 999px;
      background: rgba(242, 200, 121, .08);
      color: var(--gold-light);
      font-size: 10px;
      font-weight: 700;
      letter-spacing: .14em;
      text-transform: uppercase;
    }
    .snow-toggle {
      width: 34px;
      height: 34px;
      flex: 0 0 34px;
      border: 1px solid rgba(242, 200, 121, .4);
      border-radius: 50%;
      background: rgba(242, 200, 121, .1);
      color: var(--gold-light);
      font-size: 16px;
      cursor: pointer;
      transition: transform .2s ease, opacity .2s ease;
    }
    .snow-toggle:hover { transform: rotate(18deg) scale(1.08); }
    .snow-toggle.off { opacity: .4; }
    button:focus-visible, input:focus-visible, select:focus-visible {
      outline: 2px solid var(--gold);
      outline-offset: 3px;
    }

    .title-wrap { position: relative; margin-top: 20px; }
    .santa-hat {
      position: absolute;
      top: -30px;
      left: 50%;
      width: 78px;
      height: 48px;
      margin-left: -39px;
      transform-origin: 22% 92%;
      animation: hatSway 3.8s ease-in-out infinite;
      pointer-events: none;
    }
    @keyframes hatSway {
      0%, 100% { transform: rotate(-7deg); }
      50% { transform: rotate(8deg); }
    }
    h1 {
      margin: 0;
      font-size: 42px;
      font-weight: 800;
      letter-spacing: -.055em;
      line-height: 1.1;
      background: linear-gradient(100deg, #fff8e8 10%, var(--gold) 55%, #fff8e8 90%);
      -webkit-background-clip: text;
      background-clip: text;
      -webkit-text-fill-color: transparent;
      color: transparent;
      text-shadow: 0 8px 24px rgba(242, 200, 121, .16);
    }
    .subtitle { margin: 8px 0 22px; color: var(--muted); font-size: 14px; }
    .subtitle .dot { margin: 0 5px; color: var(--gold); }

    /* Tab dengan indikator yang bergeser. */
    .tabs {
      position: relative;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0;
      padding: 5px;
      margin-bottom: 22px;
      border: 1px solid var(--line);
      border-radius: 16px;
      background: rgba(3, 18, 28, .55);
    }
    .tab-indicator {
      position: absolute;
      top: 5px;
      bottom: 5px;
      left: 5px;
      width: calc(50% - 5px);
      border-radius: 12px;
      background: linear-gradient(135deg, var(--cranberry-light), #7a1d31);
      box-shadow: 0 8px 20px rgba(180, 35, 63, .35);
      transition: transform .38s cubic-bezier(.2, .8, .2, 1);
    }
    .tabs.temp .tab-indicator { transform: translateX(100%); }
    .tab {
      position: relative;
      z-index: 1;
      border: 0;
      border-radius: 12px;
      padding: 11px 12px;
      background: transparent;
      color: var(--muted);
      font: inherit;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      transition: color .25s ease;
    }
    .tab.active { color: #fff8e8; }
    .form-panel.swap-in { animation: panelIn .38s ease both; }
    @keyframes panelIn {
      from { opacity: 0; transform: translateX(16px); }
      to { opacity: 1; transform: translateX(0); }
    }

    label {
      display: block;
      margin-bottom: 8px;
      color: var(--gold-light);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: .08em;
      text-transform: uppercase;
    }
    input, select {
      width: 100%;
      padding: 13px 14px;
      border: 1px solid var(--line);
      border-radius: 13px;
      background: rgba(3, 18, 28, .55);
      color: var(--text);
      font: inherit;
      outline: none;
      transition: border-color .2s ease, box-shadow .2s ease;
    }
    input:hover, select:hover { border-color: rgba(242, 200, 121, .45); }
    input:focus, select:focus {
      border-color: var(--gold);
      box-shadow: 0 0 0 4px rgba(242, 200, 121, .18);
    }
    .row { display: grid; grid-template-columns: 1fr auto 1fr; gap: 10px; align-items: end; margin-top: 16px; }
    .swap {
      height: 46px;
      width: 46px;
      border: 1px solid rgba(242, 200, 121, .4);
      border-radius: 13px;
      background: rgba(242, 200, 121, .12);
      color: var(--gold-light);
      font-size: 20px;
      cursor: pointer;
      transition: transform .2s ease, background .2s ease;
    }
    .swap:hover { transform: translateY(-2px); background: rgba(242, 200, 121, .2); }
    .swap-icon { display: inline-block; transition: transform .5s cubic-bezier(.2, .9, .2, 1); }

    /* Tombol "Konversi" bergaya hadiah bertema merah-emas. */
    .primary {
      position: relative;
      width: 100%;
      margin-top: 20px;
      padding: 14px;
      overflow: hidden;
      border: 1px solid rgba(255, 214, 145, .65);
      border-radius: 14px;
      background: linear-gradient(135deg, #d93a52, #9c1c34);
      color: #fff8e8;
      font: inherit;
      font-weight: 800;
      cursor: pointer;
      box-shadow: 0 12px 26px rgba(180, 35, 63, .35), inset 0 1px 0 rgba(255, 255, 255, .25);
      transition: transform .2s ease, box-shadow .2s ease;
    }
    .primary::before {
      content: '';
      position: absolute;
      top: 0;
      bottom: 0;
      left: 50%;
      width: 28px;
      transform: translateX(-50%);
      background: linear-gradient(90deg, rgba(255, 214, 145, .12), rgba(255, 214, 145, .7), rgba(255, 214, 145, .12));
    }
    .primary:hover { transform: translateY(-2px); box-shadow: 0 16px 30px rgba(180, 35, 63, .45); }
    .primary:disabled { opacity: .72; cursor: wait; transform: none; }
    .primary span { position: relative; z-index: 1; }
    .btn-gift { margin-left: 6px; font-size: 15px; }
    .spin-flake { display: inline-block; font-size: 19px; animation: spin 1s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      padding: 0;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }

    /* Kotak hadiah terbuka saat hasil muncul, disusul confetti. */
    .gift-stage { position: relative; height: 0; z-index: 4; pointer-events: none; }
    .gift-box {
      position: absolute;
      left: 50%;
      top: -46px;
      width: 42px;
      height: 30px;
      margin-left: -21px;
      opacity: .85;
      transform: scale(.9);
    }
    .gift-body {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 20px;
      border: 1px solid rgba(255, 220, 150, .55);
      border-radius: 5px;
      background: linear-gradient(135deg, #b4233f, #7d1a2e);
    }
    .gift-ribbon {
      position: absolute;
      left: 50%;
      top: 10px;
      width: 6px;
      height: 20px;
      margin-left: -3px;
      background: var(--gold);
    }
    .gift-lid {
      position: absolute;
      left: -5px;
      right: -5px;
      top: 0;
      height: 10px;
      border: 1px solid rgba(255, 220, 150, .7);
      border-radius: 4px;
      background: linear-gradient(135deg, #e24d63, #a71d34);
      transition: transform .45s cubic-bezier(.2, .9, .2, 1);
    }
    .gift-stage.open .gift-lid { transform: translate3d(0, -20px, 0) rotate(-16deg); }
    .confetti { position: absolute; left: 0; right: 0; top: -42px; height: 120px; }
    .confetti-bit {
      position: absolute;
      width: 7px;
      height: 7px;
      border-radius: 2px;
      opacity: 0;
      animation: confetti var(--dur) ease-out forwards;
    }
    @keyframes confetti {
      0% { opacity: 0; transform: translate3d(0, 0, 0) rotate(0) scale(.5); }
      15% { opacity: 1; }
      100% { opacity: 0; transform: translate3d(var(--x), -130px, 0) rotate(var(--r)) scale(1); }
    }

    .result {
      position: relative;
      margin-top: 20px;
      padding: 18px;
      border: 1px solid rgba(242, 200, 121, .5);
      border-radius: 18px;
      background: linear-gradient(135deg, rgba(242, 200, 121, .16), rgba(255, 255, 255, .07));
      box-shadow: 0 14px 32px rgba(0, 0, 0, .22);
    }
    .result.pop { animation: pop .55s cubic-bezier(.2, 1.3, .3, 1) both; }
    @keyframes pop {
      0% { opacity: 0; transform: scale(.78) translateY(10px); }
      55% { opacity: 1; transform: scale(1.04) translateY(0); }
      100% { opacity: 1; transform: scale(1) translateY(0); }
    }
    .result-ribbon { position: absolute; top: -14px; right: 14px; font-size: 24px; }
    .resultText { margin: 0 0 8px; color: #fff8e8; font-size: 21px; font-weight: 800; line-height: 1.35; }
    .formula { margin: 0 0 14px; color: var(--muted); font-size: 12.5px; }
    .meta { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; color: var(--muted); font-size: 11px; }
    .meta strong { display: block; margin-top: 3px; color: var(--text); font-size: 12.5px; word-break: break-word; }
    .error {
      margin-top: 18px;
      padding: 14px 16px;
      border: 1px solid rgba(255, 154, 144, .6);
      border-radius: 14px;
      background: var(--danger-bg);
      color: #fff0ee;
      font-size: 13.5px;
    }
    .error.shake { animation: shake .42s ease; }
    @keyframes shake {
      0%, 100% { transform: translateX(0); }
      20% { transform: translateX(-7px); }
      40% { transform: translateX(6px); }
      60% { transform: translateX(-4px); }
      80% { transform: translateX(3px); }
    }
    footer {
      margin-top: 22px;
      padding-top: 16px;
      border-top: 1px solid var(--line);
      color: var(--muted);
      font-size: 11.5px;
      line-height: 1.6;
      text-align: center;
    }
    footer .footer-mark { color: var(--gold); }
    [hidden] { display: none !important; }

    /* Ornamen di sekitar kartu. */
    .decor { position: absolute; z-index: 1; pointer-events: none; user-select: none; }
    .tree-decor { left: -96px; bottom: 26px; width: 98px; opacity: .9; }
    .gift-decor { right: -84px; bottom: 40px; font-size: 54px; transform: rotate(-8deg); text-shadow: 0 10px 20px rgba(0, 0, 0, .4); }
    .mascot { position: absolute; top: 96px; right: -78px; width: 104px; z-index: 3; text-align: center; pointer-events: none; }
    .bubble {
      display: inline-block;
      margin-bottom: 4px;
      padding: 5px 9px;
      border-radius: 12px;
      background: rgba(255, 248, 232, .95);
      color: #5b1624;
      font-size: 11px;
      font-weight: 700;
      box-shadow: 0 6px 16px rgba(0, 0, 0, .3);
      animation: bob 3.2s ease-in-out infinite;
    }
    .mascot-face {
      display: inline-block;
      font-size: 46px;
      line-height: 1;
      text-shadow: 0 10px 18px rgba(0, 0, 0, .4);
      animation: float 3.2s ease-in-out infinite;
    }
    .mascot.think .mascot-face { animation: think .7s ease-in-out infinite; }
    .mascot.happy .mascot-face { animation: jump .65s ease-in-out 2; }
    .mascot.sad .mascot-face { animation: sad .7s ease-in-out; }
    @keyframes float {
      0%, 100% { transform: translateY(0); }
      50% { transform: translateY(-8px); }
    }
    @keyframes bob {
      0%, 100% { transform: translateY(0) rotate(-2deg); }
      50% { transform: translateY(-4px) rotate(2deg); }
    }
    @keyframes think {
      0%, 100% { transform: rotate(-10deg) translateY(0); }
      50% { transform: rotate(12deg) translateY(-3px); }
    }
    @keyframes jump {
      0%, 100% { transform: translateY(0) scale(1); }
      35% { transform: translateY(-18px) scale(1.12); }
      70% { transform: translateY(0) scale(.96); }
    }
    @keyframes sad {
      0%, 100% { transform: rotate(0); }
      25% { transform: rotate(-12deg); }
      75% { transform: rotate(12deg); }
    }

    @media (max-width: 760px) {
      .tree-decor { left: -42px; bottom: -22px; width: 72px; opacity: .45; }
      .gift-decor { right: -38px; bottom: -18px; font-size: 40px; opacity: .5; }
      .mascot { top: 84px; right: 2px; transform: scale(.75); transform-origin: top right; }
      .bubble { font-size: 10px; }
    }
    @media (max-width: 520px) {
      body { padding: 52px 12px 24px; }
      .card { padding: 22px 18px; border-radius: 22px; }
      h1 { font-size: 34px; }
      .santa-hat { top: -25px; width: 64px; height: 40px; margin-left: -32px; }
      .row { grid-template-columns: 1fr; gap: 12px; }
      .swap { width: 100%; height: 44px; }
      .meta { grid-template-columns: 1fr; }
      .resultText { font-size: 18px; }
      .tree-decor { display: none; }
      .gift-decor { right: -16px; bottom: -26px; opacity: .3; }
      .mascot { top: 74px; right: -2px; transform: scale(.66); }
      .bulb:nth-child(n+9) { display: none; }
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { animation: none !important; transition: none !important; }
      .snow-layer, .confetti, .gift-stage { display: none !important; }
      .santa-hat { transform: rotate(-6deg); }
      .result.pop, .form-panel.swap-in { opacity: 1; transform: none; }
    }
  </style>
</head>
<body>
  <div class="snow-layer" id="snow" aria-hidden="true"></div>

  <div class="garland" aria-hidden="true">
    <span class="wire"></span>
    <span class="bulb" style="left: 6%; --bulb: #ff5f6d; animation-delay: -.1s"></span>
    <span class="bulb" style="left: 15%; --bulb: #f2c879; animation-delay: -.3s"></span>
    <span class="bulb" style="left: 24%; --bulb: #66d19e; animation-delay: -.5s"></span>
    <span class="bulb" style="left: 33%; --bulb: #8ecbff; animation-delay: -.7s"></span>
    <span class="bulb" style="left: 42%; --bulb: #ff5f6d; animation-delay: -.9s"></span>
    <span class="bulb" style="left: 51%; --bulb: #f2c879; animation-delay: -1.1s"></span>
    <span class="bulb" style="left: 60%; --bulb: #66d19e; animation-delay: -1.3s"></span>
    <span class="bulb" style="left: 69%; --bulb: #8ecbff; animation-delay: -1.5s"></span>
    <span class="bulb" style="left: 78%; --bulb: #ff5f6d; animation-delay: -1.7s"></span>
    <span class="bulb" style="left: 87%; --bulb: #f2c879; animation-delay: -1.9s"></span>
    <span class="bulb" style="left: 94%; --bulb: #66d19e; animation-delay: -2.1s"></span>
  </div>

  <div class="stage">
    <div class="decor tree-decor" aria-hidden="true">
      <svg viewBox="0 0 120 150" xmlns="http://www.w3.org/2000/svg">
        <path d="M60 6 L72 30 H48 Z" fill="#ffe9b5" />
        <path d="M60 24 L88 72 H32 Z" fill="#0f5a46" />
        <path d="M60 52 L100 106 H20 Z" fill="#124b3d" />
        <path d="M60 80 L110 138 H10 Z" fill="#0d3b32" />
        <rect x="52" y="136" width="16" height="12" rx="2" fill="#6b3a24" />
        <circle cx="48" cy="70" r="4" fill="#e24d63" />
        <circle cx="76" cy="92" r="4" fill="#f2c879" />
        <circle cx="38" cy="118" r="4" fill="#8ecbff" />
        <circle cx="84" cy="126" r="4" fill="#e24d63" />
      </svg>
    </div>
    <div class="decor gift-decor" aria-hidden="true">🎁</div>

    <div class="mascot" id="mascot" aria-hidden="true">
      <span class="bubble" id="bubble">Ho ho ho!</span>
      <span class="mascot-face">⛄</span>
    </div>

    <main class="card">
      <div class="card-top">
        <span class="badge">✦ Selamat Natal ✦</span>
        <button type="button" class="snow-toggle" id="snowToggle" aria-pressed="true" aria-label="Matikan salju">❄</button>
      </div>

      <div class="title-wrap">
        <span class="santa-hat" aria-hidden="true">
          <svg viewBox="0 0 120 70" xmlns="http://www.w3.org/2000/svg">
            <path d="M18 52 C28 18 62 2 104 12 C86 20 74 34 68 52 Z" fill="#c62f43" />
            <path d="M12 52 C40 44 78 44 108 52 C86 66 34 66 12 52 Z" fill="#fff8ef" />
            <circle cx="104" cy="12" r="11" fill="#fff8ef" />
            <circle cx="56" cy="26" r="4" fill="#ffffff" opacity=".35" />
          </svg>
        </span>
        <h1>edge-convert</h1>
      </div>
      <p class="subtitle">Konverter Mata Uang &amp; Suhu <span class="dot" aria-hidden="true">✦</span> edisi musim dingin</p>

      <div class="tabs" id="tabs" role="tablist">
        <span class="tab-indicator" aria-hidden="true"></span>
        <button type="button" class="tab active" id="tab-currency" role="tab" aria-selected="true">Mata Uang</button>
        <button type="button" class="tab" id="tab-temperature" role="tab" aria-selected="false">Suhu</button>
      </div>

      <form id="form" class="form-panel">
        <label for="amount">Nilai</label>
        <input id="amount" type="number" step="any" inputmode="decimal" value="100" required>

        <div class="row">
          <div>
            <label for="from">Dari</label>
            <select id="from"></select>
          </div>
          <button type="button" class="swap" id="swap" title="Tukar unit" aria-label="Tukar unit">
            <span class="swap-icon" id="swapIcon" aria-hidden="true">⇆</span>
          </button>
          <div>
            <label for="to">Ke</label>
            <select id="to"></select>
          </div>
        </div>

        <button type="submit" class="primary" id="submit"><span id="submitLabel">Konversi</span><span class="btn-gift" aria-hidden="true">🎁</span></button>
      </form>

      <div class="gift-stage" id="giftStage" aria-hidden="true">
        <div class="gift-box">
          <div class="gift-body"></div>
          <div class="gift-ribbon"></div>
          <div class="gift-lid"></div>
        </div>
        <div class="confetti" id="confetti"></div>
      </div>

      <section class="result" id="result" hidden aria-live="polite">
        <span class="result-ribbon" aria-hidden="true">🎀</span>
        <p class="resultText" id="resultText"></p>
        <p class="formula" id="formula"></p>
        <div class="meta">
          <div>Lokasi edge<strong id="edge"></strong></div>
          <div>Waktu server<strong id="serverMs"></strong></div>
          <div>Round-trip<strong id="clientMs"></strong></div>
        </div>
      </section>

      <section class="error" id="error" hidden role="alert" aria-live="assertive"></section>

      <footer>
        <span class="footer-mark" aria-hidden="true">❄ 🎄 ❄</span><br>
        Powered by Cloudflare Workers (Serverless Edge Computing)
      </footer>
    </main>
  </div>

  <script>
    (function () {
      var CONFIG = {
        currency: { units: ['IDR', 'USD', 'EUR', 'JPY', 'SGD'], from: 'USD', to: 'IDR', amount: '100' },
        temperature: { units: ['Celsius', 'Fahrenheit', 'Kelvin'], from: 'Celsius', to: 'Fahrenheit', amount: '100' }
      };
      var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      var active = 'currency';
      var amountInput = document.getElementById('amount');
      var fromSelect = document.getElementById('from');
      var toSelect = document.getElementById('to');
      var tabs = document.getElementById('tabs');
      var formPanel = document.getElementById('form');
      var submitButton = document.getElementById('submit');
      var submitHTML = submitButton.innerHTML;
      var swapIcon = document.getElementById('swapIcon');
      var swapTurn = 0;
      var resultBox = document.getElementById('result');
      var errorBox = document.getElementById('error');
      var giftStage = document.getElementById('giftStage');
      var confetti = document.getElementById('confetti');
      var confettiTimer = null;
      var mascot = document.getElementById('mascot');
      var bubble = document.getElementById('bubble');
      var mascotTimer = null;
      var snowToggle = document.getElementById('snowToggle');
      var tabCurrency = document.getElementById('tab-currency');
      var tabTemperature = document.getElementById('tab-temperature');

      // 36 keping salju: ukuran, kecepatan, dan arah acak; tidak bisa diklik.
      function makeSnow() {
        if (reduceMotion) return;
        var snow = document.getElementById('snow');
        for (var i = 0; i < 36; i++) {
          var flake = document.createElement('span');
          flake.className = 'flake';
          flake.style.left = (Math.random() * 100) + '%';
          flake.style.setProperty('--size', (3 + Math.random() * 6) + 'px');
          flake.style.setProperty('--dur', (7 + Math.random() * 8) + 's');
          flake.style.setProperty('--delay', (-Math.random() * 14) + 's');
          flake.style.setProperty('--drift', ((Math.random() * 2 - 1) * 70) + 'px');
          snow.appendChild(flake);
        }
      }

      function populate(select, units, selected) {
        select.length = 0;
        for (var i = 0; i < units.length; i++) {
          var option = document.createElement('option');
          option.value = units[i];
          option.textContent = units[i];
          select.appendChild(option);
        }
        select.value = selected;
      }

      function setMascot(state, text, ms) {
        window.clearTimeout(mascotTimer);
        mascot.className = 'mascot' + (state ? ' ' + state : '');
        bubble.textContent = text || 'Ho ho ho!';
        if (ms) {
          mascotTimer = window.setTimeout(function () {
            mascot.className = 'mascot';
            bubble.textContent = 'Ho ho ho!';
          }, ms);
        }
      }

      function burstConfetti() {
        if (reduceMotion) return;
        window.clearTimeout(confettiTimer);
        confetti.innerHTML = '';
        var colors = ['#f2c879', '#e24d63', '#66d19e', '#8ecbff', '#fff8e8'];
        for (var i = 0; i < 20; i++) {
          var bit = document.createElement('span');
          bit.className = 'confetti-bit';
          bit.style.left = (35 + Math.random() * 30) + '%';
          bit.style.top = '0px';
          bit.style.background = colors[i % colors.length];
          bit.style.setProperty('--x', ((Math.random() * 2 - 1) * 130) + 'px');
          bit.style.setProperty('--r', ((Math.random() * 2 - 1) * 540) + 'deg');
          bit.style.setProperty('--dur', (600 + Math.random() * 400) + 'ms');
          confetti.appendChild(bit);
        }
        confettiTimer = window.setTimeout(function () { confetti.innerHTML = ''; }, 1200);
      }

      function clearOutput() {
        resultBox.hidden = true;
        resultBox.classList.remove('pop');
        errorBox.hidden = true;
        errorBox.textContent = '';
        errorBox.classList.remove('shake');
        giftStage.classList.remove('open');
        confetti.innerHTML = '';
      }

      // Ganti tab: isi ulang unit, geser indikator, dan sembunyikan hasil lama.
      function setTab(tab) {
        if (!CONFIG[tab]) return;
        active = tab;
        tabCurrency.classList.toggle('active', tab === 'currency');
        tabTemperature.classList.toggle('active', tab === 'temperature');
        tabCurrency.setAttribute('aria-selected', tab === 'currency' ? 'true' : 'false');
        tabTemperature.setAttribute('aria-selected', tab === 'temperature' ? 'true' : 'false');
        tabs.classList.toggle('temp', tab === 'temperature');
        var cfg = CONFIG[tab];
        populate(fromSelect, cfg.units, cfg.from);
        populate(toSelect, cfg.units, cfg.to);
        amountInput.value = cfg.amount;
        formPanel.classList.remove('swap-in');
        void formPanel.offsetWidth;
        formPanel.classList.add('swap-in');
        clearOutput();
      }

      function formatNumber(value) {
        return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(value);
      }

      function showError(message) {
        resultBox.hidden = true;
        errorBox.textContent = message;
        errorBox.hidden = false;
        errorBox.classList.remove('shake');
        void errorBox.offsetWidth;
        errorBox.classList.add('shake');
        setMascot('sad', 'Oh no...', 1600);
      }

      function showResult(data, roundTrip) {
        document.getElementById('resultText').textContent =
          formatNumber(data.amount) + ' ' + data.from + ' = ' + formatNumber(data.result) + ' ' + data.to;
        document.getElementById('formula').textContent = 'Formula: ' + data.formula;
        document.getElementById('edge').textContent = data.meta.edgeLocation;
        document.getElementById('serverMs').textContent = formatNumber(data.meta.processingMs) + ' ms';
        document.getElementById('clientMs').textContent = formatNumber(roundTrip) + ' ms';
        errorBox.hidden = true;
        giftStage.classList.remove('open');
        void giftStage.offsetWidth;
        giftStage.classList.add('open');
        resultBox.hidden = false;
        resultBox.classList.remove('pop');
        void resultBox.offsetWidth;
        resultBox.classList.add('pop');
        burstConfetti();
        setMascot('happy', 'Hore!', 1600);
      }

      makeSnow();
      if (reduceMotion) {
        snowToggle.hidden = true;
      } else {
        snowToggle.addEventListener('click', function () {
          var off = document.body.classList.toggle('snow-off');
          snowToggle.setAttribute('aria-pressed', off ? 'false' : 'true');
          snowToggle.setAttribute('aria-label', off ? 'Nyalakan salju' : 'Matikan salju');
          snowToggle.classList.toggle('off', off);
        });
      }

      tabCurrency.addEventListener('click', function () { setTab('currency'); });
      tabTemperature.addEventListener('click', function () { setTab('temperature'); });
      document.getElementById('swap').addEventListener('click', function () {
        var tmp = fromSelect.value;
        fromSelect.value = toSelect.value;
        toSelect.value = tmp;
        swapTurn += 180;
        swapIcon.style.transform = 'rotate(' + swapTurn + 'deg)';
        clearOutput();
      });
      amountInput.addEventListener('input', clearOutput);
      fromSelect.addEventListener('change', clearOutput);
      toSelect.addEventListener('change', clearOutput);

      // Browser hanya mengirim request; perhitungan ada di Worker.
      formPanel.addEventListener('submit', function (event) {
        event.preventDefault();
        clearOutput();
        var amount = Number(amountInput.value);
        if (amountInput.value.trim() === '' || !Number.isFinite(amount)) {
          showError('Masukkan angka yang valid.');
          return;
        }
        submitButton.disabled = true;
        submitButton.setAttribute('aria-busy', 'true');
        submitButton.innerHTML = '<span class="spin-flake" aria-hidden="true">❄</span><span class="sr-only">Memproses...</span>';
        setMascot('think', 'Hmm...', 0);
        var started = performance.now();

        fetch('/api/convert', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: active,
            amount: amount,
            from: fromSelect.value,
            to: toSelect.value
          })
        })
          .then(function (response) {
            return response.json().catch(function () {
              return { ok: false, error: 'Respons server bukan JSON.' };
            }).then(function (data) {
              return { response: response, data: data };
            });
          })
          .then(function (result) {
            var roundTrip = Math.round((performance.now() - started) * 100) / 100;
            if (!result.response.ok || !result.data.ok) {
              var err = new Error(result.data.error || 'Permintaan gagal.');
              err.api = true;
              throw err;
            }
            showResult(result.data, roundTrip);
          })
          .catch(function (err) {
            showError(err.api ? err.message : 'Gagal terhubung ke server: ' + err.message);
          })
          .finally(function () {
            submitButton.disabled = false;
            submitButton.removeAttribute('aria-busy');
            submitButton.innerHTML = submitHTML;
          });
      });

      setTab('currency');
    })();
  </script>
</body>
</html>`;

export default {
  async fetch(request, env, ctx) {
    const startedAt = performance.now();
    const { pathname } = new URL(request.url);

    // GET / -> halaman aplikasi, lengkap dengan HTML/CSS/JS internal.
    if (pathname === '/') {
      if (request.method !== 'GET') {
        return errorResponse('Method tidak diizinkan.', 405);
      }
      return new Response(HTML, {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=UTF-8' },
      });
    }

    // Endpoint konversi: hanya POST yang diterima.
    if (pathname === '/api/convert') {
      if (request.method !== 'POST') {
        return errorResponse('Method tidak diizinkan. Gunakan POST.', 405);
      }
      return handleConvert(request, startedAt);
    }

    return errorResponse('Halaman tidak ditemukan.', 404);
  },
};
