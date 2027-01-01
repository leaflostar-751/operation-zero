// Cash for shops (guns, car parts). One instance on the app: app.wallet. Saved in the browser (localStorage), listeners get told on every change.
const K = 'oz_wallet_v1';
export class Wallet {
  constructor() { this.cash = 0; this.listeners = []; try { const v = JSON.parse(localStorage.getItem(K)); if (v && Number.isFinite(v.cash)) this.cash = Math.max(0, Math.floor(v.cash)); else this.cash = 300; } catch (_) { this.cash = 300; } }
  save() { try { localStorage.setItem(K, JSON.stringify({ cash: this.cash })); } catch (_) { /* storage may be blocked */ } }
  add(n, reason = '') { n = Math.floor(n); if (!(n > 0)) return this.cash; this.cash += n; this.save(); this.listeners.forEach((f) => f(this.cash, n, reason)); return this.cash; }
  /** @returns {boolean} true when there was enough cash (and it was taken) */
  spend(n, reason = '') { n = Math.floor(n); if (!(n >= 0) || n > this.cash) return false; this.cash -= n; this.save(); this.listeners.forEach((f) => f(this.cash, -n, reason)); return true; }
  onChange(f) { this.listeners.push(f); }
}
