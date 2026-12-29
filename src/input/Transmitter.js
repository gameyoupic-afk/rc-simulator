const clamp = (v, min = -1, max = 1) => Math.max(min, Math.min(max, v));
const noCommand = () => ({ roll: 0, pitch: 0, yaw: 0, throttle: 0 });
const names = { roll: '에일러론', pitch: '엘리베이터', yaw: '러더', throttle: '스로틀' };
const channels = Object.keys(names);
const keys = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyX', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

function profile(mode = 2) {
  return {
    mode, rate: 90, expo: 25,
    axis: { roll: 2, pitch: mode === 2 ? 3 : 1, yaw: 0, throttle: mode === 2 ? 1 : 3 },
    trim: noCommand(), reverse: {}, calibration: {}
  };
}

const modeKey = 'sagot.stickMode';
function savedMode() {
  try {
    const mode = Number(localStorage.getItem(modeKey));
    return mode === 1 || mode === 2 ? mode : null;
  } catch { return null; }
}

// Preserve custom horizontal assignments and per-axis calibration when
// exchanging the physical vertical axes. The throttle has no neutral detent.
function changeLayout(settings, mode) {
  if (mode === settings.mode) return;
  const {axis} = settings;
  [axis.pitch, axis.throttle] = [axis.throttle, axis.pitch];
  settings.mode = mode;
}

function readPads() {
  try {
    return Array.from(navigator.getGamepads?.() ?? []).filter(pad => pad?.connected && pad.axes.length >= 4);
  } catch {
    return [];
  }
}

// A calibrated channel can have unequal movement on either side of neutral.
// The throttle uses only its endpoints; the default assumes an upward stick.
function decode(axes, settings, sticks) {
  const output = noCommand();
  for (const key of channels) {
    const index = settings.axis[key];
    const value = axes[index];
    if (!Number.isFinite(value)) return null;
    const { min, max, center } = settings.calibration[index] ?? { min: -1, max: 1, center: 0 };
    const sign = settings.reverse[key] ? -1 : 1;
    if (key === 'throttle') {
      output.throttle = clamp(0.5 - sign * ((value - min) / (max - min) - 0.5), 0, 1);
      if (sticks) sticks.throttle = output.throttle;
      continue;
    }
    const raw = (value - center) / (value > center ? max - center : center - min);
    // Show calibrated travel even when trim or a response curve alters the command.
    if (sticks) sticks[key] = sign * clamp(raw);
    const x = sign * Math.sign(raw) * clamp((Math.abs(raw) - 0.035) / 0.965, 0, 1);
    const shaped = x + (x ** 3 - x) * settings.expo / 100;
    output[key] = clamp((shaped * settings.rate + settings.trim[key]) / 100);
  }
  return output;
}

export class Transmitter {
  constructor(panel, target = window, pads = readPads) {
    this.panel = panel;
    this.pads = pads;
    this.device = null;
    this.settings = profile(savedMode() ?? 2);
    this.held = new Set();
    this.taps = new Set();
    this.reset();
    this.events = new AbortController();
    const listen = (name, listener) => target.addEventListener(name, listener, { signal: this.events.signal });
    listen('keydown', event => {
      if (!keys.has(event.code) || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target?.closest?.('input, select, textarea, [contenteditable="true"]')) return;
      event.preventDefault();
      if (event.repeat) return;
      if (event.code === 'KeyX') this.reset();
      this.held.add(event.code);
      this.taps.add(event.code);
    });
    listen('keyup', event => this.held.delete(event.code));
    listen('blur', () => this.reset());
    listen('gamepadconnected', () => this.refreshDevices());
    listen('gamepaddisconnected', event => {
      if (event.gamepad.index === this.device?.index) this.selectDevice(null);
      this.refreshDevices();
    });
    if (panel) this.mount();
  }

  reset() {
    this.taps.clear();
    this.held.clear();
    this.touch = null;
    this.throttle = 0;
    this.armed = false;
    this.stickInput = noCommand();
    this.label = this.device ? 'USB · 스로틀 최저로' : '키보드';
  }

  currentPad() {
    return this.pads().find(pad => pad.index === this.device?.index && pad.id === this.device.id);
  }

  setMode(mode) {
    if (this.sweep || ![1,2].includes(mode)) return;
    changeLayout(this.settings, mode);
    try { localStorage.setItem(modeKey, String(mode)); } catch { /* session only */ }
    if (this.device) this.save();
    else this.reset();
    this.renderSettings();
  }

  selectDevice(pad) {
    this.device = pad ? { index: pad.index, id: pad.id } : null;
    this.sweep = null;
    this.reset();
    const preferred = savedMode();
    this.settings = profile(preferred ?? this.settings.mode);
    if (pad) {
      this.storageKey = 'sagot.tx.v1.' + pad.id;
      try {
        const saved = JSON.parse(localStorage.getItem(this.storageKey));
        if (saved && channels.every(key => Number.isInteger(saved.axis[key]) && saved.axis[key] < pad.axes.length)
          && saved.reverse && saved.trim && saved.calibration) this.settings = saved;
      } catch { /* Device preferences are optional in private browsing. */ }
    }
    if (preferred) changeLayout(this.settings, preferred);
    this.renderSettings();
  }

  save() {
    this.reset();
    try { localStorage.setItem(this.storageKey, JSON.stringify(this.settings)); } catch { /* Session only. */ }
  }

  read(dt) {
    const down = code => Number(this.held.has(code) || this.taps.has(code));
    const cut = down('KeyX');
    if (cut) {
      this.taps.clear();
      this.armed = false;
      this.throttle = 0;
      return noCommand();
    }
    if (this.touch) {
      this.label = '터치';
      this.throttle = 0;
      this.armed = false;
      this.taps.clear();
      const { roll = 0, pitch = 0, yaw = 0, throttle = 0 } = this.touch;
      return { roll: clamp(roll), pitch: clamp(pitch), yaw: clamp(yaw), throttle: clamp(throttle, 0, 1) };
    }
    if (this.device) {
      this.taps.clear();
      const pad = this.currentPad();
      if (!pad) {
        this.selectDevice(null);
        this.refreshDevices();
        return noCommand();
      }
      if (this.sweep) return noCommand();
      const input = decode(pad.axes, this.settings, this.stickInput);
      if (!input) {
        this.reset();
        return noCommand();
      }
      if (input.throttle <= 0.035) {
        this.armed = true;
        input.throttle = 0;
      }
      this.label = this.armed ? 'USB · Mode ' + this.settings.mode : 'USB · 스로틀 최저로';
      if (!this.armed) input.throttle = 0;
      return input;
    }
    this.label = '키보드';
    const tapOnly = !this.held.has('KeyW') && !this.held.has('KeyS');
    const seconds = clamp(dt, tapOnly ? 0.035 : 0, 0.1);
    this.throttle = clamp(this.throttle + (down('KeyW') - down('KeyS')) * seconds, 0, 1);
    const output = {
      throttle: this.throttle,
      pitch: 0.52 * (down('ArrowDown') - down('ArrowUp')),
      roll: 0.65 * (down('ArrowRight') - down('ArrowLeft')),
      yaw: 0.5 * (down('KeyD') - down('KeyA'))
    };
    this.taps.clear();
    return output;
  }

  mount() {
    this.panel.innerHTML = `
      <div class="tx-row"><label>입력 장치 <select data-source></select></label></div>
      <div class="tx-hint" data-guide>USB 송신기를 연결한 뒤 스틱을 움직이거나 버튼을 눌러 주세요.</div>
      <div data-settings hidden></div>`;
    this.source = this.panel.querySelector('[data-source]');
    this.options = this.panel.querySelector('[data-settings]');
    this.guide = this.panel.querySelector('[data-guide]');
    this.source.onchange = () => this.selectDevice(this.pads().find(pad => String(pad.index) === this.source.value));
    this.source.onfocus = () => this.refreshDevices();
    this.refreshDevices();
    // The flight loop pauses when settings are open. Keep sampling the
    // transmitter independently so the calibration sweep still sees extrema.
    this.monitor = setInterval(() => {
      if (!this.device || !this.panel.getClientRects().length) return;
      const pad = this.currentPad();
      if (!pad) {
        this.selectDevice(null);
        this.refreshDevices();
        return;
      }
      if (this.sweep) this.sampleSweep(pad.axes);
      const input = decode(pad.axes, this.settings, this.stickInput);
      for (const key of channels) {
        const display = this.options.querySelector('[data-value="' + key + '"]');
        if (display) display.textContent = input ? Math.round(input[key] * 100) + '%' : '—';
      }
    }, 40);
  }

  refreshDevices() {
    if (!this.source) return;
    const options = [new Option('키보드', '')];
    for (const pad of this.pads()) options.push(new Option('USB ' + (pad.index + 1) + ' · ' + pad.id.slice(0, 32), pad.index));
    this.source.replaceChildren(...options);
    this.source.value = this.device?.index ?? '';
  }

  renderSettings() {
    if (!this.options) return;
    this.onLayoutChange?.();
    const pad = this.currentPad();
    this.options.hidden = !pad;
    this.guide.hidden = !!pad;
    if (!pad) return;
    const s = this.settings;
    const axisOptions = Array.from(pad.axes, (_, i) => '<option value="' + i + '">축 ' + (i + 1) + '</option>').join('');
    this.options.innerHTML = `
      <div class="tx-row">
        <label>듀얼 레이트 % <input type="number" min="10" max="100" data-setting="rate"></label>
        <label>엑스포 % <input type="number" min="0" max="90" data-setting="expo"></label>
      </div>
      <div class="tx-channels" style="display:grid;grid-template-columns:auto 1fr auto 1fr auto;align-items:center;gap:6px">
        <span>채널</span><span>입력</span><span>반전</span><span>트림 %</span><span>출력</span>
        ${channels.map(key => `
          <span>${names[key]}</span>
          <select data-axis="${key}" aria-label="${names[key]} 축">${axisOptions}</select>
          <input type="checkbox" data-reverse="${key}" aria-label="${names[key]} 반전">
          ${key === 'throttle' ? '<span>—</span>' : `<input type="number" data-trim="${key}" min="-20" max="20" aria-label="${names[key]} 트림">`}
          <span class="tx-value" data-value="${key}"></span>`).join('')}
      </div>
      <div class="tx-row"><button type="button" data-calibrate>보정 시작</button>
        <button type="button" data-defaults>기본값</button></div>
      <div class="tx-hint" role="status">비행 전 스로틀을 최저로 내려 주세요.</div>`;
    for (const el of this.options.querySelectorAll('input[type=number]')) {
      const owner = el.dataset.trim ? s.trim : s;
      const key = el.dataset.trim || el.dataset.setting;
      el.value = owner[key];
      el.onchange = () => {
        el.value = owner[key] = clamp(Math.round(Number(el.value)), Number(el.min), Number(el.max));
        this.save();
      };
    }
    for (const el of this.options.querySelectorAll('[data-axis]')) {
      const key = el.dataset.axis;
      el.value = s.axis[key];
      el.onchange = () => {
        // Swap an already assigned channel, rather than silently duplicating it.
        const index = Number(el.value);
        const previous = channels.find(k => s.axis[k] === index);
        if (previous) s.axis[previous] = s.axis[key];
        s.axis[key] = index;
        s.calibration = {};
        this.save();
        this.renderSettings();
      };
    }
    for (const el of this.options.querySelectorAll('[data-reverse]')) {
      const key = el.dataset.reverse;
      el.checked = !!s.reverse[key];
      el.onchange = () => { s.reverse[key] = el.checked; this.save(); };
    }
    this.options.querySelector('[data-calibrate]').onclick = () => this.calibrate();
    this.options.querySelector('[data-defaults]').onclick = () => {
      if (!this.sweep) {
        this.settings = profile(this.settings.mode);
        this.save();
      }
      this.sweep = null;
      this.renderSettings();
    };
  }

  sampleSweep(axes) {
    for (const key of channels) {
      const axis = this.settings.axis[key];
      const value = axes[axis];
      const range = this.sweep[axis] ??= { min: value, max: value };
      range.min = Math.min(value, range.min);
      range.max = Math.max(value, range.max);
    }
  }

  calibrate() {
    const pad = this.currentPad();
    if (!pad) return;
    const hint = this.options.querySelector('.tx-hint');
    if (!this.sweep) {
      this.reset();
      this.sweep = {};
      this.onLayoutChange?.();
      this.sampleSweep(pad.axes);
      this.options.querySelectorAll('input,select').forEach(el => { el.disabled = true; });
      this.options.querySelector('[data-calibrate]').textContent = '중립 저장';
      this.options.querySelector('[data-defaults]').textContent = '취소';
      hint.textContent = '모든 축을 양 끝까지 움직이고 스로틀은 최저, 나머지는 중립에 두고 저장하세요.';
      return;
    }
    this.sampleSweep(pad.axes);
    for (const key of channels) {
      const axis = this.settings.axis[key];
      const range = this.sweep[axis];
      const span = range.max - range.min;
      range.center = key === 'throttle' ? (range.min + range.max) / 2 : pad.axes[axis];
      if (!(span > 0.45 && range.center > range.min + 0.15 * span && range.center < range.max - 0.15 * span)) {
        hint.textContent = names[key] + ' 축의 전체 범위와 중립 위치를 다시 확인하세요.';
        return;
      }
    }
    this.settings.calibration = this.sweep;
    this.sweep = null;
    this.save();
    this.renderSettings();
    this.options.querySelector('.tx-hint').textContent = '보정 완료 · 스로틀 출력이 최저에서 0%인지 확인하세요.';
  }

  dispose() {
    clearInterval(this.monitor);
    this.events.abort();
    if (this.panel) this.panel.replaceChildren();
  }
}
