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
  <title>edge-convert — Konverter Mata Uang & Suhu</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #f4f6fb;
      --surface: #ffffff;
      --text: #172033;
      --muted: #667085;
      --border: #e4e7ec;
      --accent: #4f46e5;
      --accent-soft: #eef2ff;
      --danger: #b42318;
      --danger-soft: #fef3f2;
      --shadow: 0 18px 50px rgba(16, 24, 40, 0.10);
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #0d111c;
        --surface: #171d2b;
        --text: #edf1f8;
        --muted: #9aa5b8;
        --border: #2b3446;
        --accent: #8b8cf7;
        --accent-soft: #22284a;
        --danger: #f97066;
        --danger-soft: #3a1d20;
        --shadow: 0 18px 50px rgba(0, 0, 0, 0.35);
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px 16px;
      background: var(--bg);
      color: var(--text);
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
    }
    .card {
      width: 100%;
      max-width: 560px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 22px;
      box-shadow: var(--shadow);
      padding: 28px;
    }
    h1 { margin: 0; font-size: 30px; letter-spacing: -0.04em; }
    .subtitle { margin: 6px 0 22px; color: var(--muted); font-size: 14px; }
    .tabs {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
      padding: 5px;
      margin-bottom: 22px;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 13px;
    }
    .tab {
      border: 0;
      border-radius: 9px;
      padding: 10px 12px;
      background: transparent;
      color: var(--muted);
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }
    .tab.active { background: var(--surface); color: var(--accent); box-shadow: 0 2px 8px rgba(16,24,40,.08); }
    label { display: block; margin-bottom: 7px; color: var(--muted); font-size: 13px; font-weight: 600; }
    input, select {
      width: 100%;
      padding: 12px 13px;
      border: 1px solid var(--border);
      border-radius: 11px;
      background: var(--bg);
      color: var(--text);
      font: inherit;
      outline: none;
    }
    input:focus, select:focus { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
    .row { display: grid; grid-template-columns: 1fr auto 1fr; gap: 10px; align-items: end; margin-top: 16px; }
    .swap {
      height: 45px;
      width: 45px;
      border: 1px solid var(--border);
      border-radius: 11px;
      background: var(--accent-soft);
      color: var(--accent);
      font-size: 20px;
      cursor: pointer;
    }
    .primary {
      width: 100%;
      margin-top: 20px;
      padding: 13px;
      border: 0;
      border-radius: 11px;
      background: var(--accent);
      color: #fff;
      font: inherit;
      font-weight: 700;
      cursor: pointer;
    }
    .primary:disabled { opacity: .6; cursor: wait; }
    .result, .error { margin-top: 20px; padding: 16px; border-radius: 13px; }
    .result { background: var(--accent-soft); border: 1px solid var(--accent); }
    .resultText { margin: 0 0 6px; font-size: 20px; font-weight: 700; line-height: 1.35; }
    .formula { margin: 0 0 12px; color: var(--muted); font-size: 13px; }
    .meta { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; font-size: 12px; color: var(--muted); }
    .meta strong { display: block; color: var(--text); font-size: 13px; word-break: break-word; }
    .error { background: var(--danger-soft); border: 1px solid var(--danger); color: var(--danger); font-size: 14px; }
    footer { margin-top: 24px; padding-top: 16px; border-top: 1px solid var(--border); color: var(--muted); font-size: 12px; text-align: center; }
    [hidden] { display: none !important; }
    @media (max-width: 520px) {
      .card { padding: 20px; border-radius: 18px; }
      .row { grid-template-columns: 1fr; }
      .swap { width: 100%; }
      .meta { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <main class="card">
    <h1>edge-convert</h1>
    <p class="subtitle">Konverter Mata Uang & Suhu</p>

    <div class="tabs" role="tablist">
      <button type="button" class="tab active" id="tab-currency" role="tab" aria-selected="true">Mata Uang</button>
      <button type="button" class="tab" id="tab-temperature" role="tab" aria-selected="false">Suhu</button>
    </div>

    <form id="form">
      <label for="amount">Nilai</label>
      <input id="amount" type="number" step="any" inputmode="decimal" value="100" required>

      <div class="row">
        <div>
          <label for="from">Dari</label>
          <select id="from"></select>
        </div>
        <button type="button" class="swap" id="swap" title="Tukar unit" aria-label="Tukar unit">⇄</button>
        <div>
          <label for="to">Ke</label>
          <select id="to"></select>
        </div>
      </div>

      <button type="submit" class="primary" id="submit">Konversi</button>
    </form>

    <section class="result" id="result" hidden>
      <p class="resultText" id="resultText"></p>
      <p class="formula" id="formula"></p>
      <div class="meta">
        <div>Lokasi edge<strong id="edge"></strong></div>
        <div>Waktu server<strong id="serverMs"></strong></div>
        <div>Round-trip<strong id="clientMs"></strong></div>
      </div>
    </section>

    <section class="error" id="error" hidden></section>

    <footer>Powered by Cloudflare Workers (Serverless Edge Computing)</footer>
  </main>

  <script>
    (function () {
      var CONFIG = {
        currency: { units: ['IDR', 'USD', 'EUR', 'JPY', 'SGD'], from: 'USD', to: 'IDR', amount: '100' },
        temperature: { units: ['Celsius', 'Fahrenheit', 'Kelvin'], from: 'Celsius', to: 'Fahrenheit', amount: '100' }
      };
      var active = 'currency';
      var amountInput = document.getElementById('amount');
      var fromSelect = document.getElementById('from');
      var toSelect = document.getElementById('to');
      var submitButton = document.getElementById('submit');
      var resultBox = document.getElementById('result');
      var errorBox = document.getElementById('error');
      var tabCurrency = document.getElementById('tab-currency');
      var tabTemperature = document.getElementById('tab-temperature');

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

      function clearOutput() {
        resultBox.hidden = true;
        errorBox.hidden = true;
        errorBox.textContent = '';
      }

      // Ganti tab: isi ulang unit dan sembunyikan hasil lama.
      function setTab(tab) {
        if (!CONFIG[tab]) return;
        active = tab;
        tabCurrency.classList.toggle('active', tab === 'currency');
        tabTemperature.classList.toggle('active', tab === 'temperature');
        tabCurrency.setAttribute('aria-selected', tab === 'currency' ? 'true' : 'false');
        tabTemperature.setAttribute('aria-selected', tab === 'temperature' ? 'true' : 'false');
        var cfg = CONFIG[tab];
        populate(fromSelect, cfg.units, cfg.from);
        populate(toSelect, cfg.units, cfg.to);
        amountInput.value = cfg.amount;
        clearOutput();
      }

      function formatNumber(value) {
        return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(value);
      }

      function showError(message) {
        resultBox.hidden = true;
        errorBox.textContent = message;
        errorBox.hidden = false;
      }

      function showResult(data, roundTrip) {
        document.getElementById('resultText').textContent =
          formatNumber(data.amount) + ' ' + data.from + ' = ' + formatNumber(data.result) + ' ' + data.to;
        document.getElementById('formula').textContent = 'Formula: ' + data.formula;
        document.getElementById('edge').textContent = data.meta.edgeLocation;
        document.getElementById('serverMs').textContent = formatNumber(data.meta.processingMs) + ' ms';
        document.getElementById('clientMs').textContent = formatNumber(roundTrip) + ' ms';
        errorBox.hidden = true;
        resultBox.hidden = false;
      }

      tabCurrency.addEventListener('click', function () { setTab('currency'); });
      tabTemperature.addEventListener('click', function () { setTab('temperature'); });
      document.getElementById('swap').addEventListener('click', function () {
        var tmp = fromSelect.value;
        fromSelect.value = toSelect.value;
        toSelect.value = tmp;
        clearOutput();
      });
      amountInput.addEventListener('input', clearOutput);
      fromSelect.addEventListener('change', clearOutput);
      toSelect.addEventListener('change', clearOutput);

      // Browser hanya mengirim request; perhitungan ada di Worker.
      document.getElementById('form').addEventListener('submit', function (event) {
        event.preventDefault();
        clearOutput();
        var amount = Number(amountInput.value);
        if (amountInput.value.trim() === '' || !Number.isFinite(amount)) {
          showError('Masukkan angka yang valid.');
          return;
        }
        submitButton.disabled = true;
        submitButton.textContent = 'Memproses...';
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
            submitButton.textContent = 'Konversi';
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
