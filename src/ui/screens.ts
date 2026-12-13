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
  private readonly start = el<HTMLButtonElement>("start-btn");
  private readonly restart = el<HTMLButtonElement>("restart-btn");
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
  private readonly deadMissions = document.getElementById("dead-missions");
  private readonly deadGoal = document.getElementById("dead-goal");
  private readonly deadGoalLabel = document.getElementById("dead-goal-label");
  private readonly deadGoalFill = document.getElementById("dead-goal-fill");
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
    this.hud.classList.remove("on");
    this.reviveRow.classList.add("hidden");
  }

  showRun(): void {
    this.title.classList.add("hidden");
    this.dead.classList.add("hidden");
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
    const gapToBest = Math.round(best) - result.distance;
    if (result.distance > 0 && result.distance >= Math.round(best)) {
      this.deadBest.textContent = `NEW BEST • ${result.distance} M`;
    } else if (gapToBest > 0 && gapToBest <= 10) {
      this.deadBest.textContent = `SO CLOSE — ${gapToBest} M TO BEST (${Math.round(best)} M)`;
    } else {
      this.deadBest.textContent = `Best ${Math.round(best)} m`;
    }
    if (this.deadMissions) {
      this.deadMissions.innerHTML = "";
      for (const m of result.missions) {
        const pill = document.createElement("div");
        pill.className = `mission-pill${m.done ? " done" : ""}`;
        pill.textContent = `${m.done ? "✓" : "•"} ${m.label} (${m.progress}/${m.target})`;
        this.deadMissions.appendChild(pill);
      }
    }
    this.updateNextGoal(result, best);
    this.reviveRow.classList.toggle("hidden", !revivable);
    this.dead.classList.remove("hidden");
    this.title.classList.add("hidden");
    this.hud.classList.remove("on");
    this.clearToast();
  }

  hideResults(): void {
    this.dead.classList.add("hidden");
    this.reviveRow.classList.add("hidden");
  }

  clearToast(): void {
    this.toast.textContent = "";
    this.toast.className = "";
    this.toastTimer = 0;
  }

  hideRevive(): void {
    this.reviveRow.classList.add("hidden");
  }

  setAdBusy(busy: boolean): void {
    this.revive.disabled = busy;
    this.restart.disabled = busy;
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

  private updateNextGoal(result: RunResult, best: number): void {
    if (!this.deadGoal || !this.deadGoalLabel || !this.deadGoalFill) return;
    let bestRatio = -1;
    let label = "";
    if (best > 5 && result.distance < Math.round(best)) {
      const r = result.distance / best;
      if (r > bestRatio) {
        bestRatio = r;
        const left = Math.max(1, Math.round(best) - result.distance);
        label = `So close: ${left} m from Best (${Math.round(r * 100)}%)`;
      }
    }
    for (const m of result.missions) {
      if (m.done || m.target <= 0) continue;
      const r = m.progress / m.target;
      if (r >= bestRatio) {
        bestRatio = r;
        label = `Next goal: ${m.label} (${m.progress}/${m.target})`;
      }
    }
    if (bestRatio < 0) {
      this.deadGoal.classList.add("hidden");
      return;
    }
    this.deadGoal.classList.remove("hidden");
    this.deadGoalLabel.textContent = label;
    this.deadGoalFill.style.width = `${Math.max(8, Math.min(100, Math.round(bestRatio * 100)))}%`;
  }

  private stampFor(result: RunResult): string {
    if (result.cause === "sponge") return "Caught";
    if (result.cause === "coffee") return "Coffee";
    if (result.cause === "saw") return "Saw";
    if (result.cause === "gap") return "Folded";
    return "Buckled";
  }
}
