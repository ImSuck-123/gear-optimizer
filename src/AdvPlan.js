import {Hacks} from './assets/ItemAux';
import {Hack} from './Hack';

export const ADV = Hacks.findIndex(hack => hack[0] === 'Adventure');
const TICKS_PER_DAY = 24 * 60 * 60 * 50;
const INCOME_GROWTH = 1.025; // daily exp income grows 2.5% a day
const EXP_PER_POWER = 3;

export const ADV_DEFAULTS = {
    days: 30,
    lifetimeExp: 0,
    dailyExp: 0,
    currentExp: 0,
    expPower: 0,
    basePower: 0,
    r3Exp: 0
};

// advance the hack by `ticks` at a constant speed, keeping partial progress
function run(progress, ticks, rate, work, maxLevel) {
    let {level, filled} = progress;
    while (ticks > 0 && level < maxLevel) {
        const needed = Math.ceil(work[level] * (1 - filled) / rate);
        if (needed <= ticks) {
            ticks -= needed;
            level++;
            filled = 0;
        } else {
            filled += ticks * rate / work[level];
            ticks = 0;
        }
    }
    progress.level = level;
    progress.filled = filled;
}

export function plan(state) {
    const input = {...ADV_DEFAULTS, ...state.advstats};
    Object.keys(ADV_DEFAULTS).forEach(key => input[key] = Number(input[key]));
    const hackstats = state.hackstats;
    const rpow = Number(hackstats.rpow);
    const rcap = Number(hackstats.rcap);
    const speed = Number(hackstats.hackspeed);
    const startLevel = Number(hackstats.hacks[ADV].level);
    const target = Number(hackstats.hacks[ADV].goal);
    const days = Math.floor(input.days);

    const errors = [];
    if (!(days >= 1 && days <= 1000)) errors.push('Time must be between 1 and 1000 days.');
    if (!(input.r3Exp > 0)) errors.push('Enter the lifetime exp you have spent on R3.');
    if (!(input.basePower > 0)) errors.push('Enter your current base adventure power.');
    if (!(input.currentExp >= 0 && input.dailyExp >= 0)) errors.push('Exp values cannot be negative.');
    if (!(rpow > 0 && rcap > 0 && speed > 0)) errors.push('Enter R power, R cap and hack speed on the Hacks tab.');
    if (errors.length > 0) {
        return {errors: errors};
    }

    const hack = new Hack(state);
    const maxLevel = Hacks[ADV][5];
    // ticks needed for each level at a speed of 1
    const work = [];
    for (let level = 0; level < maxLevel; level++) {
        work[level] = Hacks[ADV][1] * (level + 1) * 1.0078 ** level;
    }
    // income[n] is the total income of the first n days
    const income = [0];
    for (let day = 1; day <= days; day++) {
        income[day] = income[day - 1] + input.dailyExp * INCOME_GROWTH ** (day - 1);
    }

    // hack speed on a given day, when income goes into R3 for the first `r3Days` days
    const rate = (day, r3Days) => {
        // a day's income is spent at the end of that day, current exp right away
        const bought = input.currentExp + income[Math.min(day - 1, r3Days)];
        // R power and R cap both grow as much as the exp spent on R3 does
        const factor = (input.r3Exp + bought) / input.r3Exp;
        return rpow * rcap * speed * factor * factor;
    };

    const rows = [];
    for (let r3Days = 0; r3Days <= days; r3Days++) {
        const hackday = Math.min(r3Days + 1, days);
        const progress = {level: startLevel, filled: 0};
        let beforeHackday = startLevel;
        for (let day = 1; day <= days; day++) {
            if (day === hackday) {
                beforeHackday = progress.level;
                if (progress.level < target) {
                    // the hackday ends at the target set on the Hacks tab
                    progress.level = Math.min(target, maxLevel);
                    progress.filled = 0;
                    continue;
                }
            }
            run(progress, TICKS_PER_DAY, rate(day, r3Days), work, maxLevel);
        }
        const bought = (income[days] - income[r3Days]) / EXP_PER_POWER;
        const basePower = input.basePower + bought;
        const bonus = hack.bonus(progress.level, ADV);
        rows.push({
            r3Days: r3Days,
            advDays: days - r3Days,
            hackday: hackday,
            beforeHackday: beforeHackday,
            level: progress.level,
            bonus: bonus,
            expPower: input.expPower + bought,
            basePower: basePower,
            power: basePower * bonus / 100
        });
    }
    const best = rows.reduce((a, b) => b.power > a.power
        ? b
        : a);

    // no hackday: hack from the current level while buying R3 as the best plan does
    const progress = {level: startLevel, filled: 0};
    for (let day = 1; day <= days; day++) {
        run(progress, TICKS_PER_DAY, rate(day, best.r3Days), work, maxLevel);
    }
    const startBonus = hack.bonus(startLevel, ADV);
    const passive = {
        level: progress.level,
        milestones: hack.milestones(progress.level, ADV) - hack.milestones(startLevel, ADV),
        bonus: hack.bonus(progress.level, ADV),
        growth: 100 * (hack.bonus(progress.level, ADV) / startBonus - 1)
    };

    const warnings = [];
    if (input.expPower > input.basePower) {
        warnings.push('Exp base adventure power is higher than base adventure power, which should include it.');
    }
    if (input.lifetimeExp > 0 && input.r3Exp + input.expPower * EXP_PER_POWER > input.lifetimeExp) {
        warnings.push('R3 exp plus the cost of your exp adventure power is more than your lifetime exp. Check these inputs.');
    }
    if (target <= startLevel) {
        warnings.push('The Adventure target on the Hacks tab is not above your current level, so the hackday adds nothing.');
    }

    if (target > startLevel && best.beforeHackday >= target) {
        warnings.push('Normal hacking passes the target before hackday, so the hackday adds nothing. Raise the target on the Hacks tab.');
    }

    return {
        errors: errors,
        warnings: warnings,
        rows: rows,
        best: best,
        passive: passive,
        input: input,
        startLevel: startLevel,
        startBonus: startBonus,
        target: target
    };
}
