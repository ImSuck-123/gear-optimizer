import React, {useLayoutEffect, useRef, useState} from 'react';
import {Sheet, columnName} from '../../SheetEngine';
import {Deserializer} from '../ImportSaveForm/deserializeDotNet';
import {Wishes} from '../../assets/ItemAux';
import {shorten} from '../../util';
import gameStats from '../../gamevm';

const sheets = {
    boost: require('../../sheets/boost.json'),
    exp: require('../../sheets/exp.json'),
    cards: require('../../sheets/cards.json')
};
const engines = {};
const split = a => {
    const m = /^([A-Z]+)(\d+)$/.exec(a);
    return [[...m[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0), Number(m[2])];
};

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

const fillers = {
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

// Scales the content down (never up) so that it always fits the window width: no horizontal scrolling and no wrapping.
function FitWidth(props) {
    const outer = useRef(null);
    const inner = useRef(null);
    const [scale, setScale] = useState(1);
    const [height, setHeight] = useState(undefined);
    const [shift, setShift] = useState(0);
    useLayoutEffect(() => {
        const measure = () => {
            if (!outer.current || !inner.current) return;
            const natural = Math.max(inner.current.offsetWidth, inner.current.scrollWidth);
            const available = outer.current.clientWidth;
            const z = natural > 0 ? Math.min(1, (available - 2) / natural) : 1;
            setScale(z);
            setShift(Math.max(0, (available - natural * z) / 2));
            setHeight(inner.current.offsetHeight * z);
        };
        measure();
        const timers = [100, 400, 1200].map(t => setTimeout(measure, t));
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
        window.addEventListener('resize', measure);
        const ro = window.ResizeObserver ? new window.ResizeObserver(measure) : null;
        if (ro) ro.observe(inner.current);
        return () => {
            timers.forEach(clearTimeout);
            window.removeEventListener('resize', measure);
            if (ro) ro.disconnect();
        };
    }, []);
    return <div ref={outer} style={{overflow: 'hidden', height: height, width: '100%'}}>
        <div ref={inner} style={{width: 'max-content', transform: 'translateX(' + shift + 'px) scale(' + scale + ')',
            transformOrigin: 'top left', fontSize: props.fontSize}}>{props.children}</div>
    </div>;
}

export default function SheetView(props) {
    const name = props.sheet;
    const data = sheets[name];
    const store = props.sheetstats || {};
    const edits = store[name] || {};
    const file = useRef(null);
    if (!engines[name]) engines[name] = new Sheet(data);
    const engine = engines[name];
    const inputs = {};
    Object.keys(edits).forEach(k => {
        const original = data.cells[k] && data.cells[k].v;
        inputs[k] = typeof original === 'number'
            ? (edits[k] === '' || isNaN(Number(edits[k])) ? original : Number(edits[k]))
            : edits[k];
    });
    engine.setInputs(inputs);
    // the highest-titan list depends on the difficulty: evaluate its labels and keep the choice valid
    let titanOptions = null;
    if (name === 'exp') {
        const labelsOf = () => {
            const out = [];
            for (let r = 31; r <= 63; r++) {
                const v = engine.get('A' + r);
                if (v !== '' && v !== null && v !== undefined && !(v instanceof Error)) out.push(String(v));
            }
            return out;
        };
        titanOptions = labelsOf();
        const wanted = inputs.B3 !== undefined ? inputs.B3 : data.cells.B3.v;
        if (!titanOptions.includes(wanted)) {
            // fall back to the highest titan this difficulty has, remembering which one was asked for
            inputs.B3 = titanOptions[titanOptions.length - 1];
            engine.setInputs(inputs);
        }
    }

    const save = (k, v) => props.handleSettings('sheetstats', {...store, [name]: {...edits, [k]: v}});
    const load = e => {
        const reader = new FileReader();
        const raw = e.target.files[0].type !== 'application/json';
        reader.onloadend = () => {
            const content = raw
                ? Deserializer.convertData(undefined, Deserializer.fromFile(reader.result)[1])
                : JSON.parse(reader.result);
            const [fill, todo] = fillers[name](content);
            const next = {...store, [name]: {...edits, ...fill}, [name + 'Todo']: todo};
            if (name === 'exp') {
                const [bfill, btodo] = fillers.boost(content);
                next.boost = {...(store.boost || {}), ...bfill};
                next.boostTodo = btodo;
            }
            props.handleSettings('sheetstats', next);
        };
        reader.readAsText(e.target.files[0]);
        e.target.value = null;
    };

    let maxRow = 0;
    let maxCol = 0;
    const hiddenCols = new Set(data.hiddenCols);
    const hiddenRows = new Set(data.hiddenRows.map(Number));
    Object.keys(data.cells).forEach(a => {
        const [c, r] = split(a);
        const cell = data.cells[a];
        if (cell.v === undefined && cell.f === undefined && !cell.in) return;
        maxRow = Math.max(maxRow, r);
        maxCol = Math.max(maxCol, c);
    });

    const show = (cell, v, a) => {
        if (v instanceof Error) return <span title={v.message}>#ERR</span>;
        if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
        if (typeof v === 'number') {
            if (cell.fmt && /h/.test(cell.fmt) && !/%/.test(cell.fmt)) {
                const s = Math.round(v * 86400);
                return Math.floor(s / 86400) + 'd ' + new Date(s * 1000).toISOString().slice(11, 19);
            }
            if (cell.fmt && cell.fmt.includes('%')) return shorten(v * 100, 2) + '%';
            return Math.abs(v) >= 1e4 || (v !== 0 && Math.abs(v) < 1e-3) ? shorten(v, 3) : String(Math.round(v * 1e4) / 1e4);
        }
        return v === null || v === undefined ? '' : String(v);
    };

    const hasContent = a => {
        const cell = data.cells[a];
        return Boolean(cell) && (cell.v !== undefined || cell.f !== undefined || cell.in);
    };
    const content = a => {
        const cell = data.cells[a];
        if (!cell) return null;
        if (cell.in) {
            const v = edits[a] !== undefined ? edits[a] : cell.v;
            if (typeof cell.v === 'boolean') {
                return <input type="checkbox" checked={Boolean(v)} onChange={e => save(a, e.target.checked)}/>;
            }
            if (cell.options) {
                const options = name === 'exp' && a === 'B3' && titanOptions ? titanOptions : cell.options;
                const shown = name === 'exp' && a === 'B3' && inputs.B3 !== undefined ? inputs.B3 : v;
                return <select value={String(shown)} onChange={e => save(a, e.target.value)}>
                    {options.map(o => <option key={o}>{o}</option>)}</select>;
            }
            return <input style={{width: '70px'}} value={String(v)} onFocus={e => e.target.select()}
                          onChange={e => save(a, e.target.value)}/>;
        }
        return show(cell, cell.f !== undefined ? engine.get(a) : cell.v, a);
    };
    const toolbar = <React.Fragment>
        <input ref={file} type='file' style={{display: 'none'}} onChange={load}/>
        <button onClick={() => file.current.click()}>Fill in from save file</button>

        {store[name + 'Todo'] && store[name + 'Todo'].length > 0 && <p>Still to enter yourself: {store[name + 'Todo'].join('; ')}.</p>}
    </React.Fragment>;

    if (name === 'cards' || name === 'exp' || name === 'boost') {
        const spans = {};
        const covered = new Set();
        data.merges.forEach(m => {
            const [x, y] = m.split(':').map(split);
            spans[columnName(x[0]) + x[1]] = {c1: x[0], c2: y[0]};
            for (let c = x[0]; c <= y[0]; c++) for (let r = x[1]; r <= y[1]; r++) {
                if (c !== x[0] || r !== x[1]) covered.add(columnName(c) + r);
            }
        });
        const line = '1px solid rgba(128,128,128,0.35)';
        const box = {border: '1px solid rgba(128,128,128,0.7)', borderRadius: '6px', padding: '6px 8px', margin: '0 auto 14px',
            display: 'inline-block', verticalAlign: 'top', textAlign: 'left'};
        const cellStyle = a => {
            const cell = data.cells[a] || {};
            return {background: cell.bg && !cell.in ? cell.bg : undefined, color: cell.bg && !cell.in ? '#000' : undefined,
                fontWeight: cell.b ? 'bold' : undefined, padding: '1px 5px', whiteSpace: 'nowrap', borderBottom: line};
        };
        const grid = (cols, r1, r2, header, labelCol) => {
            const out = [];
            if (header) out.push(<tr key='h'>{header.map((h, i) => <th key={i} style={{padding: '1px 5px', whiteSpace: 'nowrap',
                borderBottom: '1px solid rgba(128,128,128,0.9)'}}>{h}</th>)}</tr>);
            for (let r = r1; r <= r2; r++) {
                if (hiddenRows.has(r) || !cols.some(c => hasContent(c + r))) continue;
                if (labelCol && !hasContent(labelCol + r)) continue;
                if (labelCol && engine.get(labelCol + r) === '' && !cols.some(c => c !== labelCol && data.cells[c + r] && data.cells[c + r].in)) continue;
                const tds = [];
                cols.forEach(c => {
                    const a = c + r;
                    if (covered.has(a)) return;
                    const span = spans[a];
                    const colSpan = span ? cols.filter(x => {
                        const i = split(x + '1')[0];
                        return i >= span.c1 && i <= span.c2;
                    }).length : 1;
                    tds.push(<td key={c} colSpan={colSpan > 1 ? colSpan : undefined} style={cellStyle(a)}>{content(a)}</td>);
                });
                out.push(<tr key={r}>{tds}</tr>);
            }
            return <table style={{borderCollapse: 'collapse'}}><tbody>{out}</tbody></table>;
        };
        const field = (label, a, bold) => <span key={a} style={{marginRight: '14px', whiteSpace: 'nowrap',
            fontWeight: bold ? 'bold' : undefined}}>
            {label} {content(a)}</span>;
        if (name === 'boost') {
            const h = text => <div style={{fontWeight: 'bold', marginBottom: '3px'}}>{text}</div>;
            const zoneCols = ['D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'];
            return <div className='center'>
                <div style={{margin: '8px auto'}}>
                    <div style={{...box, margin: '0 8px 14px'}}>{h('Zone farming setup')}{grid(['A', 'B', 'C'], 2, 11, null, 'A')}</div>
                    <div style={{display: 'inline-flex', flexDirection: 'column', verticalAlign: 'top'}}>
                        <div style={{...box, margin: '0 8px 14px'}}>{h('Best zones for boosts')}{grid(zoneCols, 2, 4)}</div>
                        <div style={{...box, margin: '0 8px 14px'}}>{h('Best zones for EXP')}{grid(zoneCols, 6, 8)}</div>
                    </div>
                </div>
            </div>;
        }
        if (name === 'exp') {
            const heading2 = text => <div style={{fontWeight: 'bold', marginBottom: '3px'}}>{text}</div>;
            return <div className='center'>
                {toolbar}
                <FitWidth fontSize='17px'>
                <div style={{margin: '8px auto'}}>
                    <div style={{...box, display: 'block', width: 'max-content'}}>
                        <div style={{display: 'flex', flexWrap: 'nowrap', gap: '24px', justifyContent: 'center'}}>
                            <div>{heading2('Setup and bonuses')}{grid(['A', 'B'], 2, 29, null, 'A')}</div>
                            <div>{heading2('Quests, fruit and perks')}{grid(['C', 'D'], 2, 29, null, 'C')}</div>
                            <div style={{display: 'flex', flexDirection: 'column', gap: '12px'}}>
                                <div style={{display: 'flex', gap: '24px'}}>
                                    <div style={{display: 'flex', flexDirection: 'column', gap: '12px'}}>
                                        <div>{heading2('PP per day')}{grid(['F', 'G', 'H'], 2, 5)}</div>
                                        <div>{heading2('EXP per day')}{grid(['J', 'K', 'L', 'M'], 2, 5)}</div>
                                        <div>{heading2('ITOPOD boost')}{grid(['F', 'G', 'H', 'I'], 8, 11)}</div>
                                    </div>
                                    <div style={{display: 'flex', flexDirection: 'column', gap: '12px'}}>
                                        <div>{heading2('AP per day')}{grid(['F', 'G', 'H'], 13, 21)}</div>
                                        <div>{heading2('Major quests')}{grid(['K', 'L', 'M'], 20, 21)}</div>
                                    </div>
                                </div>
                                <div>{heading2('QP per day')}{grid(['F', 'G', 'H', 'I', 'J', 'K', 'L', 'M'], 23, 27)}</div>
                            </div>
                        </div>
                    </div>
                </div>
                <SheetView {...props} sheet='boost'/>
                </FitWidth>
            </div>;
        }
        const tierCols = ['A', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'AA', 'AB', 'AC', 'AD', 'AE', 'AF', 'AG'];
        const typeCols = [['A', 'Type'], ['B', 'Tier'], ['C', 'Min. Rarity'], ['D', 'Bonus / Mayo'], ['E', 'Bonus / Card'],
            ['F', 'Bonus / Chonk'], ['G', 'Cards/Day'], ['J', 'Chonks/Day'], ['K', 'Mayo Needed'], ['L', 'Bonus/Day'],
            ['N', 'Tags'], ['O', 'Cast Chonks'], ['AL', 'Current Bonus'], ['AM', 'Daily Bonus Effect']];
        const heading = text => <div style={{fontWeight: 'bold', marginBottom: '3px'}}>{text}</div>;
        return <div className='center'>
            {toolbar}
            <FitWidth fontSize='17px'>
            <div style={{margin: '8px auto'}}>
                <div style={box}>
                    <div style={{marginBottom: '6px'}}>
                        {field('Wimpy Wish', 'B2')}{field('Beefy Wish', 'D2')}{field('Chonk Wimpy', 'F2')}{field('Chonk Beefy', 'H2')}
                        {field('Min Cost', 'B3')}{field('Max Cost', 'D3')}{field('70s Set Bonus', 'F3')}
                        {field('Tag Effect', 'N3')}
                    </div>
                    {grid(typeCols.map(t => t[0]), 6, 19, typeCols.map(t => t[1]))}
                    <div style={{marginTop: '6px'}}>
                        {field('Mayo Needed', 'K20', true)}{field('Mayo Spare', 'K21', true)}{field('Chance of tagged card', 'N20', true)}
                        {field('Chance of castable card', 'N21', true)}
                    </div>
                </div>
            </div>
            <div style={{margin: '0 auto'}}>
                <div style={box}>
                    <div style={{display: 'flex', flexWrap: 'nowrap', gap: '16px', justifyContent: 'center'}}>
                        <div>{grid(['A', 'B', 'C', 'E', 'F', 'G'], 21, 41, ['Mayo', 'Level', 'Bonus', 'Card', 'Level', 'Bonus'])}
                            <div style={{marginTop: '4px'}}>{field('Recycle gain: card', 'H40', true)}{field('chonk', 'H41', true)}</div></div>
                        <div>{heading('Mayo production')}{grid(['J', 'K', 'L', 'M'], 22, 38)}
                            <div style={{marginTop: '6px'}}>{field('Pens (+2 tiers, 24 cards)', 'AJ5')}</div>
                            <div style={{marginTop: '6px'}}>{grid(['AI', 'AJ', 'AK'], 21, 23)}</div></div>
                        <div>{heading('Rarity table')}{grid(['O', 'P', 'Q'], 22, 29)}
                            <div style={{marginTop: '6px'}}>{heading('Recycling')}{grid(['O', 'P', 'Q'], 31, 35)}</div></div>
                    </div>
                </div>
            </div>
            <div style={{margin: '0 auto'}}>
                <div style={box}>
                    {heading('Tier value (bonus gained per tier)')}
                    {grid(tierCols, 5, 19)}
                </div>
            </div>
            <div style={{margin: '0 auto'}}>
                <div style={{...box, margin: '0 8px 14px'}}>
                    {heading('Cumulative bonus')}
                    <div style={{marginBottom: '4px'}}>{field('from tier', 'AH5')}{field('to tier', 'AI5')}</div>
                    {grid(['A', 'AH', 'AJ'], 6, 19, ['Type', 'Cumulative', 'With pens'])}
                </div>
                <div style={{...box, margin: '0 8px 14px'}}>
                    {heading('Bonus = (Con1 + Con2 * Rarity * Tier^TierCon1 * TierCon2^Tier) * Mayo / 100')}
                    {grid(['S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'AA'], 22, 36)}
                </div>
            </div>
            </FitWidth>
        </div>;
    }

    const rows = [];
    for (let r = 1; r <= maxRow; r++) {
        if (hiddenRows.has(r)) continue;
        const tds = [];
        for (let c = 1; c <= maxCol; c++) {
            const col = columnName(c);
            if (hiddenCols.has(col)) continue;
            const a = col + r;
            const cell = data.cells[a];
            if (!cell) {
                tds.push(<td key={c}/>);
                continue;
            }
            const style = {background: cell.bg && !cell.in ? cell.bg : undefined, fontWeight: cell.b ? 'bold' : undefined,
                color: cell.bg && !cell.in ? '#000' : undefined, padding: '1px 4px', whiteSpace: 'nowrap'};
            if (typeof cell.v === 'string' && cell.v.length > 45) {
                style.maxWidth = '220px';
                style.whiteSpace = 'normal';
                style.fontSize = '11px';
            }
            if (cell.in) {
                const v = edits[a] !== undefined ? edits[a] : cell.v;
                let control;
                if (typeof cell.v === 'boolean') {
                    control = <input type="checkbox" checked={Boolean(v)} onChange={e => save(a, e.target.checked)}/>;
                } else if (cell.options) {
                    control = <select value={String(v)} onChange={e => save(a, e.target.value)}>
                        {cell.options.map(o => <option key={o}>{o}</option>)}</select>;
                } else {
                    control = <input style={{width: '90px'}} value={String(v)} onFocus={e => e.target.select()}
                                     onChange={e => save(a, e.target.value)}/>;
                }
                tds.push(<td key={c} style={style}>{control}</td>);
            } else {
                const v = cell.f !== undefined ? engine.get(a) : cell.v;
                tds.push(<td key={c} style={style}>{show(cell, v, a)}</td>);
            }
        }
        rows.push(<tr key={r}>{tds}</tr>);
    }
    return <div className='center'>
        {toolbar}
        <div style={{overflowX: 'auto'}}><table style={{margin: '0 auto', fontSize: '13px'}}><tbody>{rows}</tbody></table></div>
    </div>;
}
