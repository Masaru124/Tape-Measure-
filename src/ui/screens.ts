/**
 * DOM screens. No game logic: the main class passes in finished results.
 * No exit, share or mute controls exist here by policy.
 */

import type { RunResult } from "../sim/run.ts";

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing DOM element #${id}`);
  return node as T;
}

export class Screens {
  readonly hud = el("hud");
  private readonly title = el("title");
  private readonly dead = el("dead");
  private readonly clear = el("clear");
  private readonly start = el<HTMLButtonElement>("start-btn");
  private readonly restart = el<HTMLButtonElement>("restart-btn");
  private readonly again = el<HTMLButtonElement>("again-btn");
  private readonly revive = el<HTMLButtonElement>("revive-btn");
  private readonly noThanks = el<HTMLButtonElement>("no-thanks-btn");
  private readonly reviveRow = el("revive-row");
  private readonly stamp = el("dead-stamp");
  private readonly deathLine = el("death-line");
  private readonly deadDistance = el("dead-distance");
  private readonly deadNuts = el("dead-nuts");
  private readonly deadHooks = el("dead-hooks");
  private readonly deadScore = el("dead-score");
  private readonly deadBest = el("dead-best");
  private readonly clearDistance = el("clear-distance");
  private readonly clearNuts = el("clear-nuts");
  private readonly clearHooks = el("clear-hooks");
  private readonly clearScore = el("clear-score");
  private readonly clearBest = el("clear-best");
  private readonly best = el("best-distance");
  private readonly totalNuts = el("total-nuts");
  private readonly toast = el("toast");
  private toastTimer = 0;

  constructor() {
    this.reviveRow.classList.add("hidden");
    this.noThanks.addEventListener("click", () => this.hideRevive());
  }

  onStart(callback: () => void): void {
    this.start.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      callback();
    });
  }

  onRestart(callback: () => void): void {
    this.restart.addEventListener("click", callback);
  }

  onAgain(callback: () => void): void {
    this.again.addEventListener("click", callback);
  }

  onRevive(callback: () => void): void {
    this.revive.addEventListener("click", callback);
  }

  setBest(best: number, nuts: number): void {
    this.best.textContent = String(Math.round(best));
    this.totalNuts.textContent = String(Math.round(nuts));
  }

  showTitle(): void {
    this.title.classList.remove("hidden");
    this.dead.classList.add("hidden");
    this.clear.classList.add("hidden");
    this.hud.classList.remove("on");
    this.reviveRow.classList.add("hidden");
  }

  showRun(): void {
    this.title.classList.add("hidden");
    this.dead.classList.add("hidden");
    this.clear.classList.add("hidden");
    this.reviveRow.classList.add("hidden");
    this.hud.classList.add("on");
  }

  showResults(result: RunResult, best: number, revivable: boolean): void {
    this.stamp.textContent = this.stampFor(result);
    this.deathLine.textContent = result.detail;
    this.deadDistance.textContent = String(result.distance);
    this.deadNuts.textContent = String(result.nuts);
    this.deadHooks.textContent = String(result.hooks);
    this.deadScore.textContent = String(result.score);
    this.deadBest.textContent = `Best ${Math.round(best)} m`;
    this.reviveRow.classList.toggle("hidden", !revivable);
    this.dead.classList.remove("hidden");
    this.title.classList.add("hidden");
    this.clear.classList.add("hidden");
    this.hud.classList.remove("on");
  }

  showClear(result: RunResult, best: number): void {
    this.clearDistance.textContent = String(result.distance);
    this.clearNuts.textContent = String(result.nuts);
    this.clearHooks.textContent = String(result.hooks);
    this.clearScore.textContent = String(result.score);
    this.clearBest.textContent = `Best ${Math.round(best)} m`;
    this.clear.classList.remove("hidden");
    this.title.classList.add("hidden");
    this.dead.classList.add("hidden");
    this.hud.classList.remove("on");
    this.reviveRow.classList.add("hidden");
  }

  hideResults(): void {
    this.dead.classList.add("hidden");
    this.clear.classList.add("hidden");
    this.reviveRow.classList.add("hidden");
  }

  hideRevive(): void {
    this.reviveRow.classList.add("hidden");
  }

  setAdBusy(busy: boolean): void {
    this.revive.disabled = busy;
    this.restart.disabled = busy;
    this.again.disabled = busy;
    this.revive.innerHTML = busy ? "Waiting for ad…" : '<span class="ad-badge">AD</span> Revive';
  }

  flash(message: string, kind: "good" | "danger" | "" = "", seconds = 1.8): void {
    this.toast.textContent = message;
    this.toast.className = `on ${kind}`;
    this.toastTimer = seconds;
  }

  tick(dt: number): void {
    if (this.toastTimer <= 0) return;
    this.toastTimer -= dt;
    if (this.toastTimer <= 0) this.toast.className = "";
  }

  private stampFor(result: RunResult): string {
    if (result.cause === "sponge") return "Caught";
    if (result.cause === "coffee") return "Coffee";
    if (result.cause === "saw") return "Saw";
    if (result.cause === "gap") return "Folded";
    return "Buckled";
  }
}
