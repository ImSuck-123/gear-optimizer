/* global BigInt */
import makeVM from './vm';
import ir from './ir.json';
import tables from './tables.json';

// Runs the game's own bonus formulas (translated from the game code) against a decoded save.
// Every value is computed independently so that one failure doesn't hide the others.
const BASE_RESPAWN = 4; // seconds, matches the in-game reading (0.96 s) for the test save

export function nudeStats(save) {
    // same save with all equipment special bonuses removed: the stats the game gives without gear multipliers
    const clone = o => Array.isArray(o) ? o.map(clone) : (o && typeof o === 'object' ? Object.keys(o).reduce((r, k) => { r[k] = clone(o[k]); return r; }, {}) : o);
    const n = clone(save);
    const inv = n.inventory || {};
    const strip = it => {
        if (it && typeof it === 'object') {
            for (const k of Object.keys(it)) if (/^spec\dCur$/.test(k)) it[k] = 0;
        }
    };
    ['head', 'chest', 'legs', 'boots', 'weapon', 'weapon2', 'acc1', 'acc2', 'acc3'].forEach(k => strip(inv[k]));
    (inv.accs || []).forEach(strip);
    const g = gameStats(n);
    return {
        'Nude Energy Cap': g.capEnergy, 'Nude Energy Power': g.energyPower, 'Nude Energy Bars': g.energyBar,
        'Nude Magic Cap': g.capMagic, 'Nude Magic Power': g.magicPower, 'Nude Magic Bars': g.magicBar,
        'Nude Resource 3 Cap': g.r3Cap, 'Nude Resource 3 Power': g.r3Power, 'Nude Resource 3 Bars': g.r3Bar
    };
}

export default function gameStats(save) {
    const out = {};
    let vm;
    try {
        vm = makeVM(ir, tables);
    } catch (e) {
        return out;
    }
    const root = vm.setRoot(save);
    // total BP of the completed achievements (the game keeps it as a runtime field)
    try {
        const bp = tables.AllAchievementsController.achievementBP;
        const done = (save.achievements && save.achievements.achievementComplete) || [];
        let total = 0;
        for (let i = 0; i < Math.min(bp.length, done.length); i++) if (done[i]) total += bp[i];
        vm.controller('AllAchievementsController').cache.totalBP = BigInt(total);
    } catch (e) { /* ignore */ }
    const bare = cls => ({__c: cls, raw: {}, cache: {}});
    const ctl = cls => tables[cls] ? vm.controller(cls) : bare(cls);
    const attempt = (key, f) => {
        try {
            const v = f();
            out[key] = typeof v === 'bigint' ? Number(v) : v;
        } catch (e) {
            out[key] = undefined;
        }
    };
    const ch = (name, args) => vm.call(vm.find('Character', name), [root].concat(args || []));
    const cm = (cls, name) => vm.call(vm.find(cls, name), [ctl(cls)]);
    attempt('exp', () => Number(ch('checkExpAdded', [BigInt(10000)])) / 10000);
    attempt('ap', () => Number(ch('checkAPAdded', [BigInt(10000)])) / 10000);
    attempt('pp', () => cm('ItopodPerkController', 'totalPPBonus'));
    attempt('respawnBonus', () => cm('AdventureController', 'respawnBonus'));
    attempt('respawn', () => out.respawnBonus * BASE_RESPAWN);
    attempt('yggYield', () => ch('yggdrasilYieldBonus'));
    attempt('yggYieldGear', () => {
        const inv = ctl('InventoryController');
        const t = BigInt(43);
        const spec = vm.call(vm.find('InventoryController', 'specBonus'), [inv, t]);
        return vm.call(vm.find('InventoryController', 'getBonusFactor'), [inv, spec, t]);
    });
    attempt('minorBaseQP', () => cm('BeastQuestController', 'minorQuestReward'));
    attempt('majorBaseQP', () => cm('BeastQuestController', 'majorQuestReward'));
    attempt('minorBaseAP', () => cm('BeastQuestController', 'minorQuestAPReward'));
    attempt('majorBaseAP', () => cm('BeastQuestController', 'majorQuestAPReward'));
    attempt('qpFactor', () => cm('BeastQuestController', 'questRewardFactor'));
    attempt('advPower', () => ch('totalAdvAttack'));
    attempt('loot', () => ch('lootFactor'));
    attempt('nguYgg', () => cm('AllNGUController', 'yggdrasilBonus'));
    attempt('questDrop', () => cm('BeastQuestController', 'questDropBonuses'));
    attempt('r3Power', () => ch('totalRes3Power'));
    attempt('r3Cap', () => ch('totalCapRes3'));
    attempt('hackSpeed', () => cm('HacksController', 'totalHackSpeedBonus'));
    attempt('energyPower', () => ch('totalEnergyPower'));
    attempt('nguSpeedBase', () => ch('totalNGUSpeedBonus'));
    attempt('gps', () => ch('goldPerSecond'));
    attempt('augSpeed', () => cm('AllAugsController', 'getTotalSpeedFactor'));
    // NGU speed exactly as the game's NGU stat screen multiplies it (energy / magic)
    const nguSpeed = (res, mac) => {
        const mb = (save.inventory && save.inventory.macguffinBonuses) || [];
        return ch('total' + res + 'Power') * ch('totalNGUSpeedBonus') *
            cm('AllNGUController', res.toLowerCase() + 'NGUBonus') *
            cm('AllGoldDiggerController', 'total' + res + 'NGUBonus') *
            cm('ItopodPerkController', 'total' + res + 'NGUBonus') *
            cm('TrollChallengeController', 'total' + res + 'NGUBonus') *
            (Number(mb[mac]) || 1) *
            cm('HacksController', 'total' + res + 'NGUBonus') *
            cm('BeastQuestPerkController', 'total' + res + 'NGUSpeed') *
            cm('WishesController', 'total' + res + 'NGUSpeed') *
            vm.call(vm.find('CardsController', 'getBonus'), [ctl('CardsController'), BigInt(mac - 3)]);
    };
    attempt('nguEnergy', () => nguSpeed('Energy', 4));
    attempt('nguMagic', () => nguSpeed('Magic', 5));
    attempt('wishSpeed', () => cm('WishesController', 'totalWishSpeedBonuses'));
    attempt('capEnergy', () => ch('totalCapEnergy'));
    attempt('capMagic', () => ch('totalCapMagic'));
    attempt('magicPower', () => ch('totalMagicPower'));
    attempt('energyBar', () => ch('totalEnergyBar'));
    attempt('magicBar', () => ch('totalMagicBar'));
    attempt('r3Bar', () => ch('totalRes3Bar'));
    return out;
}
