import * as THREE from 'three';
import { createAirplane } from './airplane.js';
import { FlightDynamics } from './flightDynamics.js';
import { createFlightHud } from './flightHud.js';

// A small neutral zone lets the pilot release the stick without pixel hunting.
function stick(value) {
  const travel = THREE.MathUtils.clamp((Math.abs(value) - 0.06) / 0.8, 0, 1);
  return Math.sign(value) * travel;
}

export class Flight {
  constructor(app) {
    this.app = app;
    this.active = false;
    this.forward = new THREE.Vector3();
    this.savedEye = new THREE.Vector3();
    this.savedTarget = new THREE.Vector3();
    this.keys = new Set();
    const canvas = app.renderer.domElement;
    canvas.addEventListener('pointermove', e => {
      if (!this.active) return;
      const rect = canvas.getBoundingClientRect();
      this.steer = stick(2 * (e.clientX - rect.left) / rect.width - 1);
      this.climb = stick(1 - 2 * (e.clientY - rect.top) / rect.height);
    });
    const center = () => { this.steer = this.climb = 0; };
    canvas.addEventListener('pointerleave', center);
    canvas.addEventListener('pointercancel', center);
    window.addEventListener('blur', () => { center(); this.keys.clear(); });
    window.addEventListener('keydown', e => {
      if (!this.active || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.code === 'KeyW' || e.code === 'KeyS') this.keys.add(e.code);
      if (e.code === 'KeyR' && !e.repeat) this.reset();
      if (e.code === 'Escape') app.setMode('orbit');
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
  }

  enter() {
    if (this.active) return;
    const { scene, camera, controls, hf, buildings } = this.app;
    if (!this.plane) {
      this.plane = createAirplane();
      this.state = new FlightDynamics(hf, buildings.colliders);
      this.hud = createFlightHud();
      scene.add(this.plane.group);
    }
    this.savedEye.copy(camera.position);
    this.savedTarget.copy(controls.target);
    controls.enabled = false;
    this.active = true;
    this.plane.group.visible = true;
    this.hud.show();
    this.reset();
  }

  reset() {
    this.keys.clear();
    this.steer = this.climb = 0;
    this.state.reset();
    this.chaseHeading = this.state.heading;
    this.chasePitch = this.state.pitch;
    this.update(0);
  }

  exit() {
    if (!this.active) return;
    const { camera, controls } = this.app;
    this.active = false;
    this.plane.group.visible = false;
    this.hud.hide();
    this.keys.clear();
    camera.position.copy(this.savedEye);
    controls.target.copy(this.savedTarget);
    controls.enabled = true;
    controls.update();
  }

  update(dt) {
    const { camera, controls } = this.app;
    const power = Number(this.keys.has('KeyW')) - Number(this.keys.has('KeyS'));
    this.state.update(dt, this.steer, this.climb, power);
    const { position, heading, bank, pitch, throttle } = this.state;
    this.plane.group.position.copy(position);
    this.plane.group.rotation.set(pitch, -heading, -bank, 'YXZ');
    this.plane.update(dt, throttle, bank, pitch);

    // Lag the turn slightly, keeping the horizon level and campus in view.
    const delta = heading - this.chaseHeading;
    this.chaseHeading += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-5 * dt));
    this.chasePitch = THREE.MathUtils.damp(this.chasePitch, pitch, 5, dt);
    this.forward.set(Math.sin(this.chaseHeading), 0, -Math.cos(this.chaseHeading));
    // Leave space above the instruments for the low wing in a steep turn.
    const distance = Math.max(innerHeight < 500 ? 24 : 18, 14 / camera.aspect);
    camera.position.copy(position).addScaledVector(this.forward, -distance);
    camera.position.y += distance * (0.34 - 0.65 * Math.sin(this.chasePitch));
    camera.position.y = Math.max(camera.position.y, this.state.minimumHeight(camera.position.x, camera.position.z));
    controls.target.copy(position);
    controls.target.y += distance * 0.13;
    camera.lookAt(controls.target);
    this.hud.update(this.state, this.steer, this.climb);
  }
}
