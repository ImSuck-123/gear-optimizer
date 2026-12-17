import {Factors, Hacks} from './assets/ItemAux';
import {speedmodifier} from './util';

// tick totals per (cost factor, hack), shared between renders
const TABLES = new Map();

export class Hack {
    constructor(state) {
        this.hackstats = state.hackstats;
        this.state = state;
    }

    speed() {
        if (this.cachedSpeed !== undefined) {
            return this.cachedSpeed;
        }
        let speed = this.hackstats.hackspeed;
        speed *= speedmodifier(this.hackstats, this.state, Factors.HACK, {
            rBetaPot: 2,
            rDeltaPot: 3
        });
        this.cachedSpeed = speed;
        return speed;
    }

    bonus(level, idx) {
        const hack = Hacks[idx];
        return (level * hack[2] + 100) * hack[3] ** this.milestones(level, idx);
    }

    milestones(level, idx) {
        const hack = Hacks[idx];
        const reducer = this.hackstats.hacks[idx].reducer;
        return Math.floor(level / (hack[4] - reducer));
    }

    milestoneLevel(level, idx) {
        const hack = Hacks[idx];
        const reducer = this.hackstats.hacks[idx].reducer;
        return Math.floor(level / (hack[4] - reducer)) * (hack[4] - reducer);
    }

    // totals[n] is the ticks needed to go from `level` to `level + n`
    table(level, idx) {
        const cap = this.hackstats.rcap;
        const pow = this.hackstats.rpow;
        let speed = this.speed();
        if (idx === 13) {
            speed /= this.bonus(level, idx);
        }
        const rate = cap * pow * speed;
        const reducer = idx === 13 ? this.hackstats.hacks[idx].reducer : 0;
        const key = [idx, level, reducer, rate].join(':');
        let table = TABLES.get(key);
        if (table === undefined) {
            if (TABLES.size >= 200) {
                TABLES.clear();
            }
            table = {totals: [0], level: level, rate: rate, idx: idx};
            TABLES.set(key, table);
        }
        return table;
    }

    extend(table) {
        const {totals, rate, idx} = table;
        const level = table.level + totals.length - 1;
        const sf = idx === 13 ? this.bonus(level, idx) : 1;
        totals.push(totals[totals.length - 1] + Math.ceil(Hacks[idx][1] * (level + 1) * 1.0078 ** level / (rate * sf)));
    }

    reachable(level, mins, idx) {
        const budget = mins * 60 * 50;
        if (!(budget > 0)) {
            return level;
        }
        const table = this.table(level, idx);
        const totals = table.totals;
        while (totals[totals.length - 1] < budget) {
            this.extend(table);
        }
        // the numbers overflowed (absurdly high levels): stop where they did
        if (Number.isNaN(totals[totals.length - 1])) {
            return level + totals.length - 1;
        }
        // last level whose total fits in the budget
        let low = 0;
        let high = totals.length - 1;
        while (low < high) {
            const mid = (low + high + 1) >> 1;
            if (totals[mid] <= budget) {
                low = mid;
            } else {
                high = mid - 1;
            }
        }
        return level + low;
    }

    time(level, target, idx) {
        if (!(level < target)) {
            return 0;
        }
        const table = this.table(level, idx);
        const steps = Math.ceil(target - level);
        while (table.totals.length <= steps) {
            this.extend(table);
        }
        return table.totals[steps];
    }
}
