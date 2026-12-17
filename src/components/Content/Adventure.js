import React, {Component} from 'react';
import ReactGA from 'react-ga';
import {ADV, ADV_DEFAULTS, plan} from '../../AdvPlan';
import {shorten} from '../../util';

const FIELDS = [
    ['days', 'Time (days)'],
    ['lifetimeExp', 'Lifetime exp'],
    ['dailyExp', 'Daily exp income (grows 2.5% a day)'],
    ['currentExp', 'Current exp'],
    ['expPower', 'Current exp base adventure power'],
    ['basePower', 'Current base adventure power'],
    ['r3Exp', 'Lifetime exp spent on R3']
];

class AdventureComponent extends Component {
    handleChange(event, name) {
        this.props.handleSettings('advstats', {
            ...ADV_DEFAULTS,
            ...this.props.advstats,
            [name]: event.target.value
        });
    }

    results() {
        const result = plan(this.props);
        if (result.errors.length > 0) {
            return <div>{result.errors.map(error => <p key={error}>{error}</p>)}</div>;
        }
        const {best, rows, input, passive} = result;
        const gain = (after, before) => before > 0
            ? ' (+' + shorten(100 * (after / before - 1), 1) + '%)'
            : '';
        const shown = rows.filter(row => row.r3Days === 0 || row.r3Days === rows.length - 1 ||
            Math.abs(row.r3Days - best.r3Days) <= 3);
        return <div>
            {result.warnings.map(warning => <p key={warning}><b>{'Warning: ' + warning}</b></p>)}
            <h3>{'Buy R3 for ' + best.r3Days + ' days, then adventure power for ' + best.advDays + ' days'}</h3>
            <p>
                {'Hackday on day ' + best.hackday + ': Adventure hack level ' + best.beforeHackday + ' to ' +
                Math.max(best.beforeHackday, result.target) + '. Level at the end: ' + best.level + '.'}
                <br/>
                {'Exp adventure power: ' + shorten(input.expPower, 2) + ' to ' + shorten(best.expPower, 2) +
                gain(best.expPower, input.expPower) + '. Base adventure power: ' + shorten(input.basePower, 2) +
                ' to ' + shorten(best.basePower, 2) + gain(best.basePower, input.basePower) + '.'}
            </p>
            <h3>{'Passive hacking only (no hackday)'}</h3>
            <p>
                {'Level ' + result.startLevel + ' to ' + passive.level + ' in ' + input.days + ' days: +' +
                passive.milestones + ' milestones.'}
                <br/>
                {'Hack bonus ' + shorten(result.startBonus, 2) + '% to ' + shorten(passive.bonus, 2) +
                '%, growth +' + shorten(passive.growth, 2) + '%.'}
            </p>
            <h3>{'Compare plans'}</h3>
            <table className='center' cellPadding='4'>
                <tbody>
                <tr>
                    <th>Days on R3</th>
                    <th>Days on adv power</th>
                    <th>Final hack level</th>
                    <th>Hack bonus</th>
                    <th>Base adv power</th>
                    <th>Base × hack bonus</th>
                    <th>Compared to best</th>
                </tr>
                {shown.map(row => <tr key={row.r3Days} style={{fontWeight: row === best ? 'bold' : 'normal'}}>
                    <td>{row.r3Days}</td>
                    <td>{row.advDays}</td>
                    <td>{row.level}</td>
                    <td>{shorten(row.bonus, 2)}%</td>
                    <td>{shorten(row.basePower, 2)}</td>
                    <td>{shorten(row.power, 2)}</td>
                    <td>{(100 * (row.power / best.power - 1)).toFixed(2)}%</td>
                </tr>)}
                </tbody>
            </table>
        </div>;
    }

    render() {
        ReactGA.pageview('/adventure/');
        const input = {...ADV_DEFAULTS, ...this.props.advstats};
        const hackstats = this.props.hackstats;
        const adventure = hackstats.hacks[ADV];
        return (<div className='center'>
            <form onSubmit={(e) => e.preventDefault()}>
                <table className='center'>
                    <tbody>
                    {FIELDS.map(([name, label]) => <tr key={name}>
                        <td>{label}</td>
                        <td>
                            <label>
                                <input style={{width: '140px', margin: '5px'}} type="number" step="any" min="0"
                                       value={input[name]} onFocus={(e) => e.target.select()}
                                       onChange={(e) => this.handleChange(e, name)}/>
                            </label>
                        </td>
                    </tr>)}
                    </tbody>
                </table>
            </form>
            <p>
                {'From the Hacks tab: Adventure level ' + adventure.level + ', hackday target ' + adventure.goal +
                ', ' + adventure.reducer + ' milestone reducers, R power ' + hackstats.rpow + ', R cap ' +
                hackstats.rcap + ', hack speed ' + hackstats.hackspeed + '.'}
            </p>
            {this.results()}
        </div>);
    }
}

export default AdventureComponent;
