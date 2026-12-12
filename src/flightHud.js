export function createFlightHud() {
  const hud = document.createElement('div');
  hud.id = 'flight-hud';
  hud.hidden = true;
  hud.innerHTML = `
    <style>
      #flight-hud {
        position: fixed; inset: 0; z-index: 5; pointer-events: none;
        color: #fff; font-variant-numeric: tabular-nums;
        --gold: #ffda79;
      }
      #flight-hud section {
        position: absolute; left: 50%; transform: translateX(-50%);
        bottom: max(12px, env(safe-area-inset-bottom));
        width: min(440px, 96vw); box-sizing: border-box;
        border: 1px solid #cfe6dc40; border-radius: 12px;
        background: rgba(5, 45, 35, .91); backdrop-filter: blur(8px);
        box-shadow: 0 3px 12px #00120b30;
      }
      #flight-hud dl, #flight-hud footer {
        display: grid; grid-template-columns: repeat(4, 1fr);
        align-items: center; text-align: center;
      }
      #flight-hud dl { margin: 10px 0; }
      #flight-hud dl > div + div { border-left: 1px solid #ffffff33; }
      #flight-hud dt {
        font-size: clamp(9px, 2.5vw, 10px); font-weight: 600;
        text-transform: uppercase; letter-spacing: .09em; color: #c1d8cf;
      }
      #flight-hud dd {
        margin: 2px 0 0; font-size: clamp(17px, 5vw, 23px);
        font-weight: 600; line-height: 1.1;
      }
      #flight-hud small { font-size: .58em; color: var(--gold); }
      #flight-hud footer {
        padding: 7px 0; border-top: 1px solid #ffffff25;
        font-size: clamp(10px, 2.7vw, 12px); color: #e0ebe6;
      }
      #flight-hud kbd { font: inherit; font-weight: 600; color: var(--gold); }
      #flight-hud .cue {
        position: absolute; bottom: calc(100% + 5px); left: 50%;
        transform: translateX(-50%); width: max-content; padding: 3px 10px;
        background: rgba(5, 45, 35, .91); border-radius: 7px;
        color: var(--gold); font: 600 12px/15px system-ui, sans-serif;
      }
      #flight-hud .cue:empty { display: none; }
      @media (max-height: 599px) {
        #flight-hud .cue {
          left: 0; transform: none; max-width: 22vw; padding: 3px 6px;
          font-size: 11px; text-align: center;
        }
      }
      #flight-hud .reticle {
        position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
        width: clamp(46px, 10vmin, 84px); aspect-ratio: 1;
        border: 1px solid #ffffff80; border-radius: 50%;
        filter: drop-shadow(0 1px 2px #00160fbb);
      }
      #flight-hud .reticle::before, #flight-hud .reticle::after {
        content: ''; position: absolute; top: 50%; width: 21%; height: 2px;
        background: #fffe; transform: translateY(-50%);
      }
      #flight-hud .reticle::before { left: -6%; }
      #flight-hud .reticle::after { right: -6%; }
      #flight-hud .dot {
        position: absolute; width: 7px; height: 7px; left: 50%; top: 50%;
        transform: translate(-50%, -50%); border-radius: 50%;
        background: var(--gold); border: 1px solid #103f32;
      }
      @media (max-height: 420px) {
        #flight-hud dl { margin: 5px 0; }
        #flight-hud dd { font-size: 17px; }
        #flight-hud footer { padding: 4px 0; }
      }
    </style>
    <div class="reticle" aria-hidden="true"><div class="dot"></div></div>
    <section aria-label="Flight instruments">
      <div class="cue" role="status"></div>
      <dl>
        <div><dt>Speed</dt><dd><span>–</span> <small>kt</small></dd></div>
        <div><dt>Alt AGL</dt><dd><span>–</span> <small>ft</small></dd></div>
        <div><dt>Heading</dt><dd><span>–</span>°</dd></div>
        <div><dt>Throttle</dt><dd><span>–</span><small>%</small></dd></div>
      </dl>
      <footer>
        <div><kbd>Mouse</kbd> steer</div><div><kbd>W/S</kbd> throttle</div>
        <div><kbd>R</kbd> reset</div><div><kbd>Esc</kbd> exit</div>
      </footer>
    </section>`;
  document.body.appendChild(hud);
  const [speed, altitude, heading, throttle] = hud.querySelectorAll('dd span');
  const dot = hud.querySelector('.dot');
  const cue = hud.querySelector('.cue');
  function display(element, value) {
    if (element.textContent !== value) element.textContent = value;
  }

  return {
    show() { hud.hidden = false; },
    hide() { hud.hidden = true; },
    update(state, steer, climb) {
      const degrees = Math.round(state.heading * 180 / Math.PI);
      display(speed, (state.speed * 3600 / 1852).toFixed(0));
      display(altitude, (Math.max(0, state.agl) / 0.3048).toFixed(0));
      display(heading, String((degrees % 360 + 360) % 360).padStart(3, '0'));
      display(throttle, (state.throttle * 100).toFixed(0));
      display(cue, state.speed < 19 ? 'Low speed · hold W' : state.returnTurn ? 'Turning toward campus' : '');
      dot.style.left = `${50 + 50 * steer}%`;
      dot.style.top = `${50 - 50 * climb}%`;
    },
  };
}
