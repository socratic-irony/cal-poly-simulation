import { MathUtils, Vector3 } from 'three';

const { clamp, damp, degToRad, smoothstep } = MathUtils;
const GRAVITY = 9.81;
const MAX_BANK = degToRad(55);
const CEILING = 1100;
const CELL = 12;
const cell = x => Math.floor(x / CELL);

export class FlightDynamics {
  constructor(hf, colliders) {
    this.hf = hf;
    this.position = new Vector3();
    this.radius = (hf.meta?.outer?.half ?? 4800) - 160;
    this.stride = 2 * cell(this.radius) + 4;

    // Conservative roof envelope, including room for the wings. WalkControls
    // caches the same bounding boxes when it indexes the campus footprints.
    this.roofs = new Map();
    for (const { bb, p, top } of colliders) {
      const bounds = bb || [Infinity, Infinity, -Infinity, -Infinity];
      if (!bb) {
        for (let i = 0; i < p.length; i += 2) {
          bounds[0] = Math.min(bounds[0], p[i]);
          bounds[1] = Math.min(bounds[1], p[i + 1]);
          bounds[2] = Math.max(bounds[2], p[i]);
          bounds[3] = Math.max(bounds[3], p[i + 1]);
        }
      }
      for (let x = cell(bounds[0] - 8); x <= cell(bounds[2] + 8); x++) {
        for (let z = cell(bounds[1] - 8); z <= cell(bounds[3] + 8); z++) {
          const key = x * this.stride + z;
          this.roofs.set(key, Math.max(this.roofs.get(key) ?? -Infinity, top));
        }
      }
    }
    this.reset();
  }

  reset() {
    const ground = this.hf.at(0, 580);
    this.position.set(0, ground + 95, 580);
    this.agl = 95;
    this.heading = 0;
    this.bank = 0;
    this.pitch = 0;
    this.speed = 34;
    this.throttle = 0.6;
    this.returnTurn = 0;
  }

  minimumHeight(x, z) {
    const roof = this.roofs.get(cell(x) * this.stride + cell(z));
    return Math.max(this.hf.at(x, z) + 23, (roof ?? -Infinity) + 10);
  }

  update(dt, steer = 0, climb = 0, power = 0) {
    // Substep slow frames, dropping accumulated time after a suspended tab.
    for (let remaining = Math.min(dt, 0.5); remaining > 0; remaining -= 1 / 60) {
      this.step(Math.min(remaining, 1 / 60), steer, climb, power);
    }
  }

  step(dt, steer, climb, power) {
    const pos = this.position;
    this.throttle = clamp(this.throttle + power * dt * 0.32, 0, 1);

    // Reserve space for a full-speed turn and keep its direction until inbound.
    const radius = Math.hypot(pos.x, pos.z);
    const outward = pos.x * Math.sin(this.heading) - pos.z * Math.cos(this.heading);
    if (radius > this.radius - 550 && outward > 0 && !this.returnTurn) {
      this.returnTurn = pos.x * Math.cos(this.heading) + pos.z * Math.sin(this.heading) > 0 ? -1 : 1;
    }
    if (outward < -0.85 * radius) this.returnTurn = 0;
    this.bank = damp(this.bank, (this.returnTurn || steer) * MAX_BANK, 2.6, dt);

    // A coordinated turn needs more lift to hold altitude. Near stall the
    // aircraft can no longer sustain that load, so lower the nose to recover.
    const load = 1 / Math.cos(this.bank);
    const lift = smoothstep(this.speed / Math.sqrt(load), 14, 21);
    const turnRate = GRAVITY * Math.tan(this.bank) / this.speed;
    this.heading += turnRate * dt;
    const requested = climb * degToRad(19) * lift - (1 - lift) * degToRad(13);

    // Sample the curved flight path, allowing time for the elevator to respond.
    let safePitch = -Math.PI / 2;
    let x = pos.x, z = pos.z;
    for (let i = 1; i <= 20; i++) {
      const bearing = this.heading + turnRate * (i - 0.5) * 0.2;
      x += this.speed * 0.2 * Math.sin(bearing);
      z -= this.speed * 0.2 * Math.cos(bearing);
      const rise = this.minimumHeight(x, z) + 4 - pos.y;
      safePitch = Math.max(safePitch, Math.atan2(rise, this.speed * i * 0.2));
    }
    const climbLimit = Math.min(0.55, (CEILING - pos.y) / (this.speed * 2));
    const target = clamp(Math.max(requested, safePitch), -0.4, climbLimit);
    this.pitch = damp(this.pitch, target, requested < safePitch ? 4 : 2.1, dt);

    // Thrust balances drag at cruise. Climbing trades airspeed for altitude.
    const drag = 3 * (this.speed / 34) ** 2 + 0.65 * (load - 1);
    const acceleration = 5 * this.throttle - drag - GRAVITY * Math.sin(this.pitch);
    this.speed = clamp(this.speed + acceleration * dt, 14, 58);
    const distance = this.speed * dt * Math.cos(this.pitch);
    pos.x += distance * Math.sin(this.heading);
    pos.z -= distance * Math.cos(this.heading);
    pos.y += this.speed * dt * Math.sin(this.pitch);
    const ground = this.hf.at(pos.x, pos.z);
    pos.y = clamp(pos.y, this.minimumHeight(pos.x, pos.z), CEILING);
    this.agl = pos.y - ground;
  }
}
