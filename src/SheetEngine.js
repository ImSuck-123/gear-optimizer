// Runs the formulas of a spreadsheet exported to JSON (see src/sheets).

const TOKEN = /\s*(?:("(?:[^"]|"")*")|(\$?[A-Z]{1,3}\$?\d+)(?![\w(])|(\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)|([A-Za-z][A-Za-z0-9._]*)|(<>|<=|>=|[-+*/^&=<>%(),:]))/y;

function tokenize(text) {
    const tokens = [];
    TOKEN.lastIndex = 0;
    while (TOKEN.lastIndex < text.length) {
        const m = TOKEN.exec(text);
        if (m === null) {
            throw new Error('cannot read formula ' + text);
        }
        if (m[1] !== undefined) tokens.push(['str', m[1].slice(1, -1).replace(/""/g, '"')]);
        else if (m[2] !== undefined) tokens.push(['ref', m[2].replace(/\$/g, '')]);
        else if (m[3] !== undefined) tokens.push(['num', Number(m[3])]);
        else if (m[4] !== undefined) tokens.push(['name', m[4].toUpperCase()]);
        else tokens.push(['op', m[5]]);
    }
    return tokens;
}

const BINDING = {'=': 1, '<>': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4, '^': 5};

function parse(formula) {
    // drop references to the sheet itself, such as eggplant!B3
    const text = formula.replace(/\b\w+!(?=\$?[A-Z])/g, '').trim();
    const tokens = tokenize(text);
    let i = 0;
    const isOp = op => tokens[i] && tokens[i][0] === 'op' && tokens[i][1] === op;
    const expect = op => {
        if (!isOp(op)) throw new Error('expected ' + op + ' in ' + text);
        i++;
    };
    const primary = () => {
        const [type, value] = tokens[i++];
        if (type === 'num' || type === 'str') return {t: 'lit', v: value};
        if (type === 'ref') return {t: 'ref', a: value};
        if (type === 'name') {
            if (value === 'TRUE' || value === 'FALSE') return {t: 'lit', v: value === 'TRUE'};
            expect('(');
            const args = [];
            while (!isOp(')')) {
                args.push(isOp(',') ? {t: 'lit', v: null} : expression(0));
                if (isOp(',')) i++;
            }
            i++;
            return {t: 'call', name: value, args: args};
        }
        if (value === '(') {
            const inner = expression(0);
            expect(')');
            return inner;
        }
        if (value === '-' || value === '+') return {t: 'sign', sign: value, x: unary()};
        throw new Error('unexpected ' + value + ' in ' + text);
    };
    const unary = () => {
        let node = primary();
        while (isOp(':') || isOp('%')) {
            if (tokens[i++][1] === '%') node = {t: 'percent', x: node};
            else node = {t: 'range', from: node, to: primary()};
        }
        return node;
    };
    const expression = min => {
        let left = unary();
        while (tokens[i] && tokens[i][0] === 'op' && BINDING[tokens[i][1]] > min) {
            const op = tokens[i++][1];
            left = {t: 'bin', op: op, l: left, r: expression(BINDING[op])};
        }
        return left;
    };
    return expression(0);
}

const position = a => {
    const m = /^([A-Z]+)(\d+)$/.exec(a);
    const col = [...m[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
    return [col, Number(m[2])];
};
export const columnName = col => (col > 26 ? columnName(Math.floor((col - 1) / 26)) : '') +
    String.fromCharCode(65 + (col - 1) % 26);

const fail = message => {
    throw new Error(message);
};
const number = v => {
    if (v === null || v === undefined || v === '') return 0;
    const n = Number(v);
    return Number.isNaN(n) ? fail('not a number: ' + v) : n;
};
const string = v => v === null || v === undefined
    ? ''
    : typeof v === 'boolean' ? String(v).toUpperCase() : String(v);

function compare(a, b) {
    const blank = other => typeof other === 'string' ? '' : typeof other === 'boolean' ? false : 0;
    if (a === null) a = blank(b);
    if (b === null) b = blank(a);
    const rank = v => typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2;
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    if (typeof a === 'string') {
        a = a.toLowerCase();
        b = b.toLowerCase();
    }
    return a < b ? -1 : a > b ? 1 : 0;
}

// values of a range, or of a single argument, as a flat list
const flat = v => v && v.rows ? [].concat(...v.rows) : [v];
const numbers = args => [].concat(...args.map(a => a && a.rows
    ? flat(a).filter(v => typeof v === 'number')
    : [number(a)]));

function matches(value, criterion) {
    const m = /^(<>|<=|>=|=|<|>)(.*)$/.exec(typeof criterion === 'string' ? criterion : '');
    if (!m) return value !== null && compare(value, criterion) === 0;
    const target = m[2] !== '' && !Number.isNaN(Number(m[2])) ? Number(m[2]) : m[2];
    const c = compare(value, target);
    return {'=': c === 0, '<>': c !== 0, '<': c < 0, '>': c > 0, '<=': c <= 0, '>=': c >= 0}[m[1]];
}

const step = (v, size, round) => {
    const s = size === undefined ? 1 : number(size);
    return s === 0 ? 0 : round(number(v) / s) * s;
};
// spreadsheets forgive tiny floating point errors when rounding
const floor = q => Math.floor(q + Math.abs(q) * 1e-14);
const ceil = q => Math.ceil(q - Math.abs(q) * 1e-14);

const FUNCTIONS = {
    SUM: (...a) => numbers(a).reduce((x, y) => x + y, 0),
    PRODUCT: (...a) => numbers(a).reduce((x, y) => x * y, 1),
    MAX: (...a) => numbers(a).reduce((x, y) => Math.max(x, y), -Infinity),
    MIN: (...a) => numbers(a).reduce((x, y) => Math.min(x, y), Infinity),
    COUNT: (...a) => [].concat(...a.map(flat)).filter(v => typeof v === 'number').length,
    COUNTA: (...a) => [].concat(...a.map(flat)).filter(v => v !== null && v !== '').length,
    COUNTIF: (range, c) => flat(range).filter(v => matches(v, c)).length,
    MAXIFS: (values, ...pairs) => {
        const found = flat(values).filter((v, i) => typeof v === 'number' &&
            pairs.every((p, j) => j % 2 === 1 || matches(flat(p)[i], pairs[j + 1])));
        return found.length ? Math.max(...found) : 0;
    },
    SUMPRODUCT: (...a) => flat(a[0]).reduce((sum, _, i) => sum + a.reduce((p, r) => {
        const v = flat(r)[i];
        return p * (typeof v === 'number' || typeof v === 'boolean' ? Number(v) : 0);
    }, 1), 0),
    VLOOKUP: (key, table, col, sorted) => {
        const c = number(col) - 1;
        if (sorted === false || sorted === 0) {
            const row = table.rows.find(r => r[0] !== null && compare(r[0], key) === 0);
            return row ? row[c] : fail('not found');
        }
        let best;
        for (const row of table.rows) {
            if (row[0] !== null && typeof row[0] === typeof key && compare(row[0], key) <= 0) best = row;
        }
        return best ? best[c] : fail('not found');
    },
    FLOOR: (v, s) => step(v, s, floor),
    CEILING: (v, s) => step(v, s, ceil),
    ROUND: (v, d) => {
        const p = 10 ** number(d === undefined ? 0 : d);
        return Math.sign(number(v)) * Math.round(Math.abs(number(v)) * p) / p;
    },
    MOD: (a, b) => number(b) === 0 ? fail('division by zero') : number(a) - number(b) * Math.floor(number(a) / number(b)),
    LOG: (v, base) => number(v) > 0
        ? Math.log10(number(v)) / Math.log10(base === undefined ? 10 : number(base))
        : fail('log of nothing'),
    POW: (a, b) => number(a) ** number(b),
    EQ: (a, b) => compare(a, b) === 0,
    NOT: a => !number(a),
    OR: (...a) => a.some(v => Boolean(number(v))),
    CONCATENATE: (...a) => a.map(string).join(''),
    LEFT: (s, n) => string(s).slice(0, n === undefined ? 1 : number(n)),
    RIGHT: (s, n) => {
        const length = n === undefined ? 1 : number(n);
        return length > 0 ? string(s).slice(-length) : '';
    },
    LEN: s => string(s).length,
    SEARCH: (needle, hay) => {
        const at = string(hay).toLowerCase().indexOf(string(needle).toLowerCase());
        return at < 0 ? fail('not found') : at + 1;
    },
    TIME: (h, m, s) => ((number(h) * 3600 + number(m) * 60 + Math.floor(number(s))) % 86400) / 86400,
    DURATION: days => {
        const total = Math.round(number(days) * 86400);
        const two = n => String(n).padStart(2, '0');
        return Math.floor(total / 3600) + ':' + two(Math.floor(total / 60) % 60) + ':' + two(total % 60);
    }
};

const PENDING = {};

export class Sheet {
    constructor(data) {
        this.cells = data.cells;
        this.parsed = {};
        this.inputs = {};
        this.cache = new Map();
        this.previous = new Map();
        this.circular = false;
        this.solved = false;
    }

    // overrides: {cell address: value} typed by the user or read from a save
    setInputs(overrides) {
        this.inputs = overrides;
        this.cache.clear();
        this.previous = new Map();
        this.circular = false;
        this.solved = false;
    }

    // Some sheets have formulas that depend on each other. Like the
    // spreadsheet, recalculate them until the numbers stop changing.
    solve() {
        this.solved = true;
        const formulas = Object.keys(this.cells).filter(a => this.cells[a].f !== undefined);
        for (let pass = 0; pass < 200; pass++) {
            this.cache = new Map();
            formulas.forEach(a => this.get(a));
            if (!this.circular) return;
            const settled = formulas.every(a => {
                const now = this.cache.get(a);
                const before = this.previous.get(a);
                if (typeof now === 'number') {
                    return typeof before === 'number' && Math.abs(now - before) <= 1e-12 * Math.abs(now);
                }
                return now instanceof Error ? before instanceof Error : now === before;
            });
            if (settled) return;
            this.previous = this.cache;
        }
    }

    // the value of a cell, or an Error if its formula fails
    get(address) {
        if (!this.solved) this.solve();
        if (this.inputs[address] !== undefined) return this.inputs[address];
        const cell = this.cells[address];
        if (cell === undefined) return null;
        if (cell.f === undefined) return cell.v === undefined ? null : cell.v;
        if (this.cache.has(address)) {
            const known = this.cache.get(address);
            if (known !== PENDING) return known;
            this.circular = true;
            const guess = this.previous.get(address);
            return guess === undefined || guess instanceof Error ? 0 : guess;
        }
        // marks the cell as being worked out
        this.cache.set(address, PENDING);
        let result;
        try {
            if (this.parsed[address] === undefined) this.parsed[address] = parse(cell.f);
            result = this.scalar(this.evaluate(this.parsed[address], address));
            if (typeof result === 'number' && !Number.isFinite(result)) result = new Error('division by zero');
        } catch (e) {
            result = e;
        }
        this.cache.set(address, result);
        return result;
    }

    value(address) {
        const v = this.get(address);
        if (v instanceof Error) throw v;
        return v;
    }

    scalar(v) {
        return v && v.rows ? v.rows[0][0] : v;
    }

    range(from, to) {
        const [c1, r1] = position(from);
        const [c2, r2] = position(to);
        const rows = [];
        for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) {
            const row = [];
            for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) {
                row.push(this.value(columnName(c) + r));
            }
            rows.push(row);
        }
        return {rows: rows};
    }

    // address of a node that points at a cell: a reference or INDIRECT in R1C1 form
    address(node, at) {
        if (node.t === 'ref') return node.a;
        if (node.t === 'call' && node.name === 'INDIRECT') {
            const text = string(this.scalar(this.evaluate(node.args[0], at)));
            const m = /^R(\d+)C(\d+)$/i.exec(text);
            return m ? columnName(Number(m[2])) + m[1] : text.replace(/\$/g, '');
        }
        return fail('not a cell reference');
    }

    evaluate(node, at) {
        const val = n => this.scalar(this.evaluate(n, at));
        switch (node.t) {
            case 'lit':
                return node.v;
            case 'ref':
                return this.value(node.a);
            case 'range':
                return this.range(this.address(node.from, at), this.address(node.to, at));
            case 'sign':
                return node.sign === '-' ? -number(val(node.x)) : val(node.x);
            case 'percent':
                return number(val(node.x)) / 100;
            case 'bin': {
                const a = val(node.l);
                const b = val(node.r);
                switch (node.op) {
                    case '+': return number(a) + number(b);
                    case '-': return number(a) - number(b);
                    case '*': return number(a) * number(b);
                    case '/': return number(b) === 0 ? fail('division by zero') : number(a) / number(b);
                    case '^': return number(a) ** number(b);
                    case '&': return string(a) + string(b);
                    case '=': return compare(a, b) === 0;
                    case '<>': return compare(a, b) !== 0;
                    case '<': return compare(a, b) < 0;
                    case '>': return compare(a, b) > 0;
                    case '<=': return compare(a, b) <= 0;
                    default: return compare(a, b) >= 0;
                }
            }
            default: {
                const {name, args} = node;
                if (name === 'IF') {
                    const branch = number(val(args[0])) ? args[1] : args[2];
                    return branch === undefined ? false : this.evaluate(branch, at);
                }
                if (name === 'IFERROR' || name === 'ISERROR') {
                    try {
                        const v = val(args[0]);
                        return name === 'ISERROR' ? false : v;
                    } catch (e) {
                        if (name === 'ISERROR') return true;
                        return args[1] === undefined ? '' : val(args[1]);
                    }
                }
                if (name === 'ROW') return position(at)[1];
                if (name === 'INDIRECT') return this.value(this.address(node, at));
                const fn = FUNCTIONS[name];
                if (fn === undefined) return fail('unknown function ' + name);
                return fn(...args.map(a => this.evaluate(a, at)));
            }
        }
    }
}
