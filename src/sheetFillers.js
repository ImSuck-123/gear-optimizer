import {Wishes} from './assets/ItemAux';
import gameStats from './gamevm';

const wishLevel = (data, name) => {
    const idx = Wishes.findIndex(w => w[0] === name);
    const wish = idx >= 0 && data.wishes && data.wishes.wishes[idx];
    return wish ? Number(wish.level) || 0 : 0;
};

// Values read from a save file. Only things that can be read for certain are filled in;
// the second list names what still has to be typed in.
const TITANS = ['GRB', 'GCT', 'Jake', 'UUG', 'Walderp', 'Beast', 'Nerd', 'GM', 'Exile', 'IH', 'RL', 'Amalgam'];
const fruitTier = (data, index) => {
    const fruit = data.yggdrasil && data.yggdrasil.fruits[index];
    return fruit ? Number(fruit.maxTier) : undefined;
};
const put = (fill, key, value) => {
    if (value !== undefined && value !== null && !Number.isNaN(value)) fill[key] = value;
};

export const fillers = {
    cards: data => {
        const fill = {};
        const perks = data.adventure.itopod.perkLevel;
        const quirks = data.beastQuest.quirkLevel;
        const wishes = (data.wishes && data.wishes.wishes) || [];
        const wish = i => (wishes[i] ? Number(wishes[i].level) || 0 : 0);
        const perk = i => Number(perks[i]) || 0;
        const quirk = i => Number(quirks[i]) || 0;
        const sets = data.inventory.itemList;
        // card types in the sheet's row order, with the index of their first tier wish
        const types = ['eNGU', 'mNGU', 'Wandoos', 'Aug', 'TM', 'Hack', 'Wish', 'AID', 'Adv', 'Drop', 'Gold', 'Daycare', 'PP', 'QP'];
        const wishBase = {eNGU: 115, Drop: 116, Wandoos: 117, Adv: 118, Hack: 119, Aug: 120, Gold: 121, PP: 122, AID: 123,
            mNGU: 124, TM: 125, QP: 126, Daycare: 127};
        const wishStep = [0, 13, 26, 59, 90];
        // tier up perks (3 blocks of 13) and quirks (4 blocks of 13) in the order the game lists them
        const perkOrder = ['Aug', 'Gold', 'Wish', 'AID', 'mNGU', 'TM', 'QP', 'Daycare', 'eNGU', 'Drop', 'Wandoos', 'Adv', 'Hack'];
        const quirkOrder = ['mNGU', 'TM', 'Wish', 'Daycare', 'eNGU', 'Drop', 'Wandoos', 'Adv', 'Hack', 'Aug', 'Gold', 'PP', 'AID'];
        // game bonus types 1 to 14 are the sheet's rows eNGU to QP
        const tags = (data.cards.taggedBonuses || []).map(t => t.value__);
        types.forEach((type, i) => {
            let tier = 1 + (sets.rockLobsterComplete ? 1 : 0);
            if (wishBase[type] !== undefined) wishStep.forEach(o => { tier += wish(wishBase[type] + o); });
            const p = perkOrder.indexOf(type);
            if (p >= 0) [161, 174, 187].forEach(b => { tier += perk(b + p); });
            const q = quirkOrder.indexOf(type);
            if (q >= 0) [99, 112, 125, 157].forEach(b => { tier += quirk(b + q); });
            fill['B' + (6 + i)] = tier;
            fill['AL' + (6 + i)] = Number(data.cards.bonuses[i + 1]);
            fill['N' + (6 + i)] = tags.includes(i + 1);
        });
        // perks 1-4, quirks 1-4 and wishes 1-6 of Faster Mayo / Faster Cards
        [201, 203, 205, 207].forEach((idx, i) => { fill['B' + (21 + i)] = perk(idx); });
        [200, 202, 204, 206].forEach((idx, i) => { fill['F' + (21 + i)] = perk(idx); });
        [139, 141, 143, 145].forEach((idx, i) => { fill['B' + (25 + i)] = quirk(idx); });
        [138, 140, 142, 144].forEach((idx, i) => { fill['F' + (25 + i)] = quirk(idx); });
        [154, 156, 158, 160, 222, 224].forEach((idx, i) => { fill['B' + (29 + i)] = wish(idx); });
        [155, 157, 159, 161, 223, 225].forEach((idx, i) => { fill['F' + (29 + i)] = wish(idx); });
        for (let i = 0; i < 6; i++) put(fill, 'K' + (25 + i), fruitTier(data, 15 + i));
        // wimpy and beefy wishes (regular cards), chonk wishes
        fill.B2 = wish(163) + wish(221) + wish(228);
        fill.D2 = wish(162) + wish(220) + wish(227);
        fill.F2 = wish(230);
        fill.H2 = wish(229);
        // tag effect: 10% base, better tags perks/quirks/wishes, +1% from the Beating Heart set
        fill.N3 = Math.round((0.10 + 0.0005 * perk(212) + 0.0004 * (perk(213) + perk(214) + perk(215))
            + 0.0005 * quirk(152) + 0.0004 * (quirk(153) + quirk(154) + quirk(155))
            + 0.0005 * wish(169) + 0.0004 * (wish(170) + wish(171) + wish(172) + wish(173))
            + (sets.beatingHeartComplete ? 0.01 : 0)) * 1e6) / 1e6;
        // Mayo generators: 1 base + perk + quirk + wish + the ones bought with AP
        fill.B36 = 1 + perk(211) + quirk(150) + wish(167) + (Number(data.arbitrary && data.arbitrary.mayoGenSlots) || 0);
        // Sadistic troll challenge completions
        const troll = data.challenges && data.challenges.trollChallenge;
        const sad = troll ? Number(troll.curSadisticCompletions) || 0 : 0;
        fill.B35 = sad >= 6;
        fill.F35 = sad >= 5;
        // set bonuses are stored as completion flags
        fill.F3 = Boolean(sets.that70sComplete);
        fill.B37 = Boolean(sets.rainbowHeartComplete);
        fill.B38 = Boolean(sets.duckComplete);
        fill.P32 = perk(216) > 0;
        fill.Q32 = quirk(156) > 0;
        return [fill, ['Minimum rarity per card type (your casting choice) and the Mayo/Poop/infuser options']];
    },
    exp: data => {
        const fill = {};
        const adv = data.adventure;
        const difficulty = data.settings && data.settings.rebirthDifficulty
            ? data.settings.rebirthDifficulty.value__
            : 0;
        fill.B2 = ['Normal', 'Evil', 'Sadistic'][difficulty] || 'Normal';
        let titan = 0;
        for (let i = 1; i <= 12; i++) if (adv['titan' + i + 'Kills'] > 0) titan = i;
        // saves that were reset after the kills (e.g. Sadistic) keep only the "unlocked" flags
        if (!titan) for (let i = 1; i <= 12; i++) if (adv['titan' + i + 'Unlocked']) titan = i;
        titan = titan || 1;
        const name = TITANS[titan - 1];
        fill.B3 = titan >= 6
            ? name + ' v' + Math.min(4, (Number(adv['titan' + titan + 'Version']) || 0) + 1)
            : name;
        const hc = data.challenges && data.challenges.hour24Challenge;
        if (hc) {
            fill.D3 = hc.curCompletions;
            fill.D4 = hc.curEvilCompletions;
            fill.D5 = hc.curSadisticCompletions;
        }
        put(fill, 'B12', Number(adv.itopodEnd));
        put(fill, 'D21', fruitTier(data, 7));
        put(fill, 'D22', fruitTier(data, 3));
        put(fill, 'D25', fruitTier(data, 9));
        put(fill, 'D26', fruitTier(data, 14));
        const perks = (adv.itopod && adv.itopod.perkLevel) || [];
        const quirks = (data.beastQuest && data.beastQuest.quirkLevel) || [];
        put(fill, 'B8', Number(perks[51]));
        put(fill, 'D20', Number(perks[34]));
        put(fill, 'D27', Number(quirks[92]));
        if (perks.length > 26) fill.F11 = Number(perks[26]) > 0;
        put(fill, 'B16', Number(perks[94]) >= 610 ? 50 : 54.5);
        const on = i => Number(perks[i]) > 0;
        fill.D23 = on(19);
        fill.D24 = on(20);
        fill.B18 = 8 - (on(91) ? 1 : 0) - (on(92) ? 1 : 0) - (on(106) ? 1 : 0) - (on(105) ? 2 : 0);
        if (data.arbitrary) fill.D28 = Boolean(data.arbitrary.hasFasterQuests);
        const spins = data.daily && Number(data.daily.totalSpins);
        if (spins >= 0) fill.D19 = [0, 7, 14, 30, 60, 120, 180, 365].filter(n => spins >= n).length - 1;
        const nr = data.challenges && data.challenges.noRebirthChallenge;
        if (nr) fill.D2 = (nr.curCompletions || 0) + (nr.curEvilCompletions || 0) + (nr.curSadisticCompletions || 0);
        fill.D10 = wishLevel(data, 'Titan 10 QP') > 0;
        fill.D11 = wishLevel(data, 'Titan 11 QP') > 0;
        fill.D12 = wishLevel(data, 'Titan 12 QP') > 0;
        fill.B24 = wishLevel(data, 'Active Quest Reward I');
        fill.B25 = wishLevel(data, 'Active Quests II');
        fill.B26 = wishLevel(data, 'V2/3/4 Titan Rewards');
        fill.D6 = wishLevel(data, 'Beast QP') > 0;
        fill.D7 = wishLevel(data, 'Greasy Nerd QP') > 0;
        fill.D8 = wishLevel(data, 'Godmother QP') > 0;
        fill.D9 = wishLevel(data, 'Exile QP') > 0;
        const sets = data.inventory.itemList;
        fill.B10 = Boolean(sets.redLiquidComplete);
        fill.B14 = Boolean(sets.blueHeartComplete);
        fill.D29 = Boolean(sets.fadComplete);
        const g = gameStats(data);
        put(fill, 'B4', g.exp);
        // money pit gold per toss follows the net GPS of the time machine (augment tab)
        if (g.gps > 0) fill.D17 = g.gps;
        put(fill, 'B5', g.ap);
        put(fill, 'B6', g.pp);
        put(fill, 'B9', g.yggYieldGear === undefined ? undefined : 1 + g.yggYieldGear);
        put(fill, 'B11', g.respawn);
        put(fill, 'B7', g.nguYgg);
        put(fill, 'B17', g.qpFactor);
        put(fill, 'B19', g.questDrop);
        put(fill, 'B20', g.questDrop);
        put(fill, 'B22', g.minorBaseQP);
        put(fill, 'B23', g.majorBaseQP);
        return [fill, []];
    },
    boost: data => {
        const fill = {};
        const g = gameStats(data);
        put(fill, 'B2', g.advPower);
        put(fill, 'B3', g.loot === undefined ? undefined : g.loot * 100);
        const sets = data.inventory.itemList;
        fill.B4 = Boolean(sets.ghostComplete);
        put(fill, 'B5', g.respawn);
        const basic = data.challenges && data.challenges.basicChallenge;
        const bought = data.purchases && Number(data.purchases.boost);
        if (basic && bought >= 0) fill.B6 = bought + 0.1 * Math.min(5, Number(basic.curCompletions) || 0);
        fill.B7 = sets.redLiquidComplete ? 0.8 : 1;
        const ne = data.challenges && data.challenges.noEquipmentChallenge;
        if (ne) fill.B8 = Math.min(5, Number(ne.curSadisticCompletions) || 0);
        return [fill, ['The two zone dropdowns (your choice)']];
    }
};
