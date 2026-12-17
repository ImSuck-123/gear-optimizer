import React, {useLayoutEffect, useRef, useState} from 'react';
import {Sheet, columnName} from '../../SheetEngine';
import {shorten} from '../../util';
import ImportSaveForm from '../ImportSaveForm/ImportSaveForm';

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
            // an input whose label is blank because the difficulty / titan hides the feature is not shown either
            const [ci, ri] = split(a);
            if (ci > 1) {
                const left = columnName(ci - 1) + ri;
                if (data.cells[left] && data.cells[left].f !== undefined && engine.get(left) === '') return null;
            }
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
                <ImportSaveForm simple={true}/>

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
        // Suggested / second best / selected zone, one column each (the sheet lays them out sideways)
        const zoneTable = (r0, valueLabel) => {
            const th = {padding: '2px 10px', textAlign: 'center', borderBottom: '1px solid rgba(128,128,128,0.9)', whiteSpace: 'nowrap'};
            const lab = {padding: '2px 10px', fontWeight: 'bold', whiteSpace: 'nowrap', borderBottom: line};
            const row = (label, cells) => <tr key={label}><td style={lab}>{label}</td>
                {cells.map((a, i) => <td key={i} style={{...cellStyle(a || 'ZZ1'), textAlign: 'center', padding: '2px 10px'}}>{a ? content(a) : '-'}</td>)}</tr>;
            return <table style={{borderCollapse: 'collapse'}}><thead><tr><th style={th}/>
                <th style={th}>Suggested</th><th style={th}>Second best</th><th style={th}>Selected</th></tr></thead>
                <tbody>
                    {row('Zone', ['D' + (r0 + 1), 'F' + (r0 + 1), 'I' + (r0 + 1)])}
                    {row(valueLabel, ['E' + (r0 + 1), 'G' + (r0 + 1), 'J' + (r0 + 1)])}
                    {row('Efficiency', [null, 'H' + (r0 + 1), 'K' + (r0 + 1)])}
                    {row('Drops', ['D' + (r0 + 2), 'F' + (r0 + 2), 'I' + (r0 + 2)])}
                </tbody></table>;
        };
        const field = (label, a, bold) => <span key={a} style={{marginRight: '14px', whiteSpace: 'nowrap',
            fontWeight: bold ? 'bold' : undefined}}>
            {label} {content(a)}</span>;
        if (name === 'boost') {
            const h = text => <div style={{fontWeight: 'bold', marginBottom: '3px'}}>{text}</div>;
            return <div className='center'>
                <div style={{margin: '8px auto'}}>
                    <div style={{...box, margin: '0 8px 14px'}}>{h('Zone farming setup')}{grid(['A', 'B', 'C'], 2, 11, null, 'A')}</div>
                    <div style={{display: 'inline-flex', flexDirection: 'column', verticalAlign: 'top'}}>
                        <div style={{...box, margin: '0 8px 14px'}}>{h('Best zones for boosts')}{zoneTable(2, 'Boost value')}</div>
                        <div style={{...box, margin: '0 8px 14px'}}>{h('Best zones for EXP')}{zoneTable(6, 'Experience value')}</div>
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
                                        <div>{heading2('AP per day')}{grid(['F', 'G', 'H', 'I'], 13, 21)}</div>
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
