// WORKOUT: ties the exercise poses (Exercise.js) and the slow muscle growth (Fitness.js) to the hero, GOKU and APEX.
//   start(who, kind, reps) / stop(who) -> the chat and the keyboard use these
//   the hero cannot walk or shoot while training (any move key, jump or fire stops it); GOKU and APEX stop by themselves when a zombie comes close
//   every finished rep trains the muscle groups of that exercise; growth is saved in the browser and shown on the model
import { Exerciser, EXERCISES } from '../characters/Exercise.js';
import { Fitness } from '../characters/Fitness.js';

export const EXERCISE_KINDS = Object.keys(EXERCISES);

export class Workout {
  constructor({ scene, hero, combat, goku, apex, zombies, vehicles }) {
    Object.assign(this, { scene, hero, combat, goku, apex, zombies, vehicles });
    this.fit = { hero: new Fitness('hero'), goku: new Fitness('goku'), apex: new Fitness('apex') };
    this.onEvent = null; this.hx = null; this.hh = null; this.saveT = 0; this.shown = {};
    for (const who of ['goku', 'apex']) {
      const p = this[who]; if (!p || !p.group) continue;
      p.exerciser = new Exerciser({
        bones: p.bones, group: p.group, scene, label: p.name,
        onRep: (k, n) => this.rep(who, k, n), onDone: (k, n) => this.done(who, k, n)
      });
      p.workout = this;
    }
    this.refreshMuscles('hero'); this.refreshMuscles('goku'); this.refreshMuscles('apex');
  }

  emit(ev) { try { this.onEvent && this.onEvent(ev); } catch (e) { console.warn('[Workout]', e); } }
  modelOf(who) { return who === 'hero' ? this.hero.humanoid && this.hero.humanoid.model : this[who] && this[who].human && this[who].human.model; }
  refreshMuscles(who) { const m = this.modelOf(who); if (m) this.shown[who] = this.fit[who].applyTo(m); }
  exerciserOf(who) { return who === 'hero' ? this.hx : this[who] && this[who].exerciser; }
  active(who) { const e = this.exerciserOf(who); return !!(e && e.active); }
  get heroBusy() { return this.active('hero'); }
  current(who) { const e = this.exerciserOf(who); return e && e.active ? { kind: e.kind, reps: e.reps, target: e.target } : null; }

  /** returns { ok, why } */
  start(who, kind, reps = 10) {
    if (!EXERCISES[kind]) return { ok: false, why: 'unknown exercise' };
    reps = Math.max(1, Math.min(200, Math.round(reps) || 10));
    if (who === 'hero') {
      if (this.vehicles && this.vehicles.mode !== 'foot') return { ok: false, why: 'in a vehicle' };
      if (!this.hero.isGrounded && this.hero.airTime > 0.3) return { ok: false, why: 'in the air' };
      this.ensureHero(); if (this.hero.isCrouching) this.hero.setCrouchState(false);
      if (this.combat && this.combat.setEquipped) { /* weapon is hidden while training */ }
      this.hx.start(kind, reps);
    } else {
      const p = this[who]; if (!p || !p.exerciser || !p.enabled) return { ok: false, why: 'partner not here' };
      if (this.vehicles && this.vehicles.mode !== 'foot') return { ok: false, why: 'partner is in the car' };
      p.command({ type: 'exercise', kind, reps });
    }
    this.emit({ type: 'start', who, kind, target: reps });
    return { ok: true };
  }
  stop(who) { const e = this.exerciserOf(who); if (e && e.active) { e.stop(); this.emit({ type: 'stop', who, kind: e.kind, n: e.reps }); return true; } return false; }

  rep(who, kind, n) {
    const f = this.fit[who]; f.addRep(kind, EXERCISES[kind].work);
    if (n % 5 === 0) this.refreshMuscles(who);
    this.emit({ type: 'rep', who, kind, n, target: this.exerciserOf(who).target });
  }
  done(who, kind, n) { this.fit[who].save(); this.refreshMuscles(who); this.emit({ type: 'done', who, kind, n }); }

  ensureHero() {
    const h = this.hero; if (!h.humanoid) return;
    if (this.hh !== h.humanoid) {
      if (this.hx) { this.hx.dropBar(); }
      this.hh = h.humanoid;
      this.hx = new Exerciser({ bones: h.bones, group: h.rootGroup, scene: this.scene, label: 'hero', onRep: (k, n) => this.rep('hero', k, n), onDone: (k, n) => this.done('hero', k, n) });
      this.refreshMuscles('hero');
    }
  }

  /** fixed step: the hero cannot act while training; a move key, jump or fire ends it */
  fixedStep(step) {
    if (!this.heroBusy) return;
    const e = this.hx;
    if (!e.ending && (Math.abs(step.moveX) + Math.abs(step.moveY) > 0.3 || step.jumpJustPressed || step.fire || step.interactJustPressed)) this.stop('hero');
    step.moveX = step.moveY = 0;
    step.sprint = step.fire = step.aim = step.handbrake = false;
    step.jumpJustPressed = step.crouchJustPressed = step.interactJustPressed = step.reloadJustPressed = step.punchJustPressed = step.kickJustPressed = step.vehicleJustPressed = false;
    if (this.combat) this.combat.weaponHideTimer = Math.max(this.combat.weaponHideTimer || 0, 0.2);
  }

  /** every frame, AFTER the normal animation and weapon pose (combat.updateFrame) */
  frame(dt) {
    this.ensureHero();
    if (this.hx && this.hx.active) {
      if (this.combat) this.combat.weaponHideTimer = Math.max(this.combat.weaponHideTimer || 0, 0.2);
      if (this.vehicles && this.vehicles.mode !== 'foot') this.hx.stop();
      this.hx.update(dt); this.hx.apply();
    }
    this.saveT += dt; if (this.saveT > 5) { this.saveT = 0; for (const k of ['hero', 'goku', 'apex']) this.fit[k].save(); }
  }

  summary(who) { return this.fit[who].summary(); }
}
