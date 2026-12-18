import React, {useRef, useState} from 'react';
import {useDispatch, useSelector} from 'react-redux';
import {Crement} from '../../actions/Crement';
import {MassUpdate} from '../../actions/MassUpdateItems';
import {Settings} from '../../actions/Settings';
import {Deserializer} from './deserializeDotNet'
import gameStats, {nudeStats} from '../../gamevm'
import {fillers} from '../../sheetFillers'

// bestiary enemy ids per zone; the zone's number in this app is its index + 2
const zoneEnemies = [[1,2,3,4],[4,5,6,7],[8,9,14,13,11,10,15,16,17],[18,19,20,21,22,25,26,27,28,29,30,31,32,23,24,37],[38,39,40,41,42,43,44,45,46,47],[49,50,51,52,53,54,55,56,57,58],[302],[59,60,61,62,63,64,65,66,66],[303],[67,68,69,70,72,73,74,71],[75,76,78,79,80,81,77,82],[304],[83,84,85,86,89,90,87,88],[91,92,93,94,95,96,97,98,100,100],[305],[101,102,103,104,105,107,106,108],[306,307,308,309,310],[109,110,111,112,113,114,115,116],[117,118,119,120,121,122,123,124,124],[311,312,313,314,315],[125,126,127,128,129,130,131,132,133,134,135,136,137],[316,317,318,319,320,321,322,323,324],[325,326,327,328,329,330,331,332],[333,334,335,336,337],[151,152,153,154,155,156,157,158],[159,160,161,162,163,164,165,166],[338,339,340,341,342],[167,168,169,170,171,172,173,174],[175,176,177,178,179,180,181,182],[183,184,185,186,187,188,189,190],[343,344,345,346,347],[191,197,193,194,195,196,192,198,199,200],[348,349,350,351,352,353,354,355],[356,357,358,359,360,361,362,363],[364,365,366,367,368],[201,202,203,204,205,206,207,208],[209,210,211,212,213,214,215,216],[217,218,219,220,221,222,223,224],[369,370,371,372],[225,226,227,228,229,230,231,232],[233,234,235,236,237,238,239,240],[241,242,243,244,245,246,247,248],[373,374,375,376],[249,250,251,252,253,254,255,256,257,258,259,260,261,262,263,264,265,266,267,268,269],[377],[378]];

// minimal boss for each zone, per difficulty
const sadisticZones = [
    // TODO: add new zones here
    [248, 44],
    [240, 42],
    [232, 41],
    [224, 40],
    [216, 38],
    [208, 37],
    [175, 36],
    [150, 35],
    [125, 34],
];

const evilZones = [
    [200, 33],
    [190, 32],
    [182, 30],
    [174, 29],
    [166, 28],
    [158, 26],
    [125, 25],
    [100, 24],
    [58, 23],
];

const normalZones = [
    [138, 22],
    [132, 21],
    [124, 20],
    [116, 19],
    [108, 17],
    [100, 16],
    [90, 14],
    [82, 13],
    [74, 11],
    [66, 10],
    [58, 8],
    [48, 6],
    [37, 5],
    [17, 4],
    [7, 3],
];

const ImportSaveForm = (props) => {
    const simple = props.simple;
    const dispatch = useDispatch();
    const optimizerState = useSelector(state => state.optimizer);
    const [disableItems, setDisableItems] = useState(false);
    let fileReader;

    const inputElem = useRef(null);

    const handleFileRead = (rawSave) => (e) => {
        let data
        if (rawSave) {
            const rawData = Deserializer.fromFile(fileReader.result)[1];
            data = Deserializer.convertData(undefined, rawData);
        } else {
            const content = fileReader.result
            data = JSON.parse(content)
        }

        console.log("Imported data", data);

        let newItemData = {...optimizerState.itemdata};

        let zone = getZoneByKills(data);
        if (zone === null) {
            zone = getZone(
                data.highestBoss,
                data.highestHardBoss,
                data.highestSadisticBoss,
            );
        }

        dispatch(Crement("zone", calculateDiff(optimizerState.zone, zone), 2, 44))
        resetItems(newItemData)
        let found = updateItemLevels(data, newItemData)
        if (disableItems) {
            disableUnownedItems(found, newItemData)
        }

        dispatch(MassUpdate(newItemData))

        let gs = {};
        try {
            gs = gameStats(data);
        } catch (err) {
            console.log('game stats failed', err);
        }

        updateNgus(data, gs)

        updateAugmentTab(data, gs)

        updateHackTab(data, gs)

        updateCapStats(data)

        updateWishTab(gs)

        updateSheets(data)
    }

    // wish tab: EMR3 power and cap plus the wish speed modifier
    const updateWishTab = (gs) => {
        const w = {};
        const set = (k, v) => {
            if (Number.isFinite(v) && v > 0) w[k] = v;
        };
        set('epow', gs.energyPower);
        set('ecap', gs.capEnergy);
        set('mpow', gs.magicPower);
        set('mcap', gs.capMagic);
        set('rpow', gs.r3Power);
        set('rcap', gs.r3Cap);
        set('wishspeed', gs.wishSpeed);
        dispatch(Settings("wishstats", {...optimizerState.wishstats, ...w}))
    }

    // exp, boost and cards tabs
    const updateSheets = (data) => {
        try {
            const old = optimizerState.sheetstats || {};
            const next = {...old};
            for (const name of ['exp', 'cards']) {
                const [fill, todo] = fillers[name](data);
                next[name] = {...(old[name] || {}), ...fill};
                next[name + 'Todo'] = todo;
            }
            const [bfill, btodo] = fillers.boost(data);
            next.boost = {...(old.boost || {}), ...bfill};
            next.boostTodo = btodo;
            dispatch(Settings("sheetstats", next))
        } catch (err) {
            console.log('sheet fill failed', err);
        }
    }

    // EMR3 stats without the gear multipliers, used by the hardcap input of the gear tab
    const updateCapStats = (data) => {
        try {
            const nude = nudeStats(data);
            const fixed = {};
            for (const k of Object.keys(nude)) {
                if (Number.isFinite(nude[k]) && nude[k] > 0) {
                    fixed[k] = nude[k];
                }
            }
            dispatch(Settings("capstats", {...optimizerState.capstats, ...fixed}))
        } catch (err) {
            console.log('nude stats failed', err);
        }
    }

    // highest zone in which at least one enemy (titans included) has been killed
    const getZoneByKills = (data) => {
        const enemies = data.bestiary && data.bestiary.enemies;
        if (!enemies || !enemies.length) {
            return null;
        }
        let highest = 0;
        zoneEnemies.forEach((ids, idx) => {
            if (ids.some(id => enemies[id] && Number(enemies[id].kills) > 0)) {
                highest = idx + 2;
            }
        });
        return highest > 0 ? Math.min(44, highest) : null;
    }

    const getZone = (B, eB, sB) => {
        let zones = [sadisticZones, evilZones, normalZones];
        let bosses = [sB, eB, B];
        for (let i = 0; i < 3; i++) {
            if (bosses[i] <= 1) {
                // not in this difficulty yet
                continue;
            }
            for (let j = 0; j < zones[i].length; j++) {
                if (bosses[i] > zones[i][j][0]) {
                    return zones[i][j][1];
                }
            }
        }
        return 2;
    }

    const updateAugmentTab = (data, gs) => {
        let energyCap = Math.max(data.capEnergy, data.curEnergy)
        let nac;
        let lsc;
        let augdata = data.challenges
        nac = augdata.noAugsChallenge.curCompletions
        lsc = augdata.laserSwordChallenge.curCompletions
        let extra = {};
        if (gs && Number.isFinite(gs.augSpeed)) extra.augspeed = gs.augSpeed;
        if (gs && Number.isFinite(gs.gps)) extra.gps = gs.gps;
        if (Number.isFinite(data.realGold)) extra.gold = data.realGold;
        dispatch(Settings("augstats", {...optimizerState.augstats, lsc: lsc, nac: nac, ecap: energyCap, ...extra}))
    }

    const updateHackTab = (data, gs) => {
        let hacks = data.hacks.hacks;

        let newState = {...optimizerState.hackstats}
        for (let i = 0; i < newState.hacks.length; i++) {
            newState.hacks[i].level = hacks[i].level
        }
        if (gs && Number.isFinite(gs.r3Power)) newState.rpow = gs.r3Power;
        if (gs && Number.isFinite(gs.r3Cap)) newState.rcap = gs.r3Cap;
        if (gs && Number.isFinite(gs.hackSpeed)) newState.hackspeed = gs.hackSpeed;
        dispatch(Settings("hackstats", newState));
    }


    const updateItemLevels = (data, newData) => {
        let equipped = data.inventory

        // fix [null, null] entries that make the accs array always have length 20
        equipped.accs = equipped.accs.filter(x => x && !isNaN(x.id));

        let foundIds = []
        const lootys = [67, 128, 169, 230, 296, 389, 431, 505]
        const pendants = [53, 76, 94, 142, 170, 229, 295, 388, 430, 504]

        let hL = 0;
        let hP = 0;

        let found = {};

        const updateItem = (item, _) => {
            if (!item) {
                // console.trace("Skipping null item in updateItem");
                return;
            }
            let id = item.id;
            let level = item.level;
            if (id !== undefined && id in newData && level !== undefined) {
                if (found[id] !== undefined) {
                    // multiple copies !
                    if (level < newData[id].level) {
                        return;
                    }
                }
                found[id] = true;
                newData[id].level = level;
                foundIds.push(id);
                if (lootys.includes(id) && id > hL) {
                    // set highest looty
                    hL = id;
                }
                if (pendants.includes(id) && id > hP) {
                    // set highest pendant
                    hP = id;
                }
            }
        };
        // gather equipment, accs, and inventory items
        for (let i of Object.keys(equipped)) {
            updateItem(equipped[i], i);
        }
        for (let i = 0; i < equipped.accs.length; i++) {
            updateItem(equipped.accs[i], i);
        }
        for (let i of Object.keys(equipped.inventory)) {
            updateItem(equipped.inventory[i], i)
        }

        let lIndex = lootys.indexOf(hL)
        let pIndex = pendants.indexOf(hP)
        let accSlots = equipped.accs.length

        let accDiff = calculateDiff(optimizerState.equip.accessory.length, accSlots)

        if (accDiff < 0) {
            for (let i = 0; i > accDiff; i--) {
                dispatch(Crement("accslots", -1, 0, 100))
            }
        } else if (accDiff > 0) {
            for (let i = 0; i < accDiff; i++) {
                dispatch(Crement("accslots", 1, 0, 100))
            }
        }

        dispatch(Crement("looty", calculateDiff(optimizerState.looty, lIndex)))
        dispatch(Crement("pendant", calculateDiff(optimizerState.pendant, pIndex)))


        return foundIds
    }

    const calculateDiff = (current, newV) => {
        return newV - current;
    }

    const updateNgus = (data, gs) => {
        let ngus = []
        for (let i = 0; i < data.NGU.skills.length; i++) {
            const skill = data.NGU.skills[i];
            let temp = {}
            temp.normal = skill.level
            temp.evil = skill.evilLevel
            temp.sadistic = skill.sadisticLevel
            ngus.push(temp)
        }

        let mngus = []
        for (let i = 0; i < data.NGU.magicSkills.length; i++) {
            const magicSkill = data.NGU.magicSkills[i];
            let temp = {}
            temp.normal = magicSkill.level
            temp.evil = magicSkill.evilLevel
            temp.sadistic = magicSkill.sadisticLevel
            mngus.push(temp)
        }

        let newState = {...optimizerState.ngustats}

        newState.quirk.e2n = data.beastQuest.quirkLevel[14] > 0
        newState.quirk.s2e = data.beastQuest.quirkLevel[89] > 0
        newState.blueHeart = data.inventory.itemList.itemMaxxed[195]
        newState.eBetaPot = data.arbitrary.energyPotion2InUse
        newState.eDeltaPot = data.arbitrary.energyPotion1Time.totalseconds > 0
        newState.energy.cap = Math.max(data.capEnergy, data.curEnergy)
        newState.energy.ngus = ngus
        newState.mBetaPot = data.arbitrary.magicPotion2InUse
        newState.mDeltaPot = data.arbitrary.magicPotion1Time.totalseconds > 0
        newState.magic.cap = Math.max(data.magic.capMagic, data.magic.curMagic)
        newState.magic.ngus = mngus
        if (gs && Number.isFinite(gs.nguEnergy)) newState.energy.nguspeed = gs.nguEnergy
        if (gs && Number.isFinite(gs.nguMagic)) newState.magic.nguspeed = gs.nguMagic

        dispatch(Settings("ngustats",
            newState
        ))
    }

    const disableUnownedItems = (foundIds, newData) => {
        for (let i of Object.keys(newData)) {
            if (!foundIds.includes(newData[i].id)) {
                newData[i].disable = true
            }
        }
    }

    const resetItems = (newdata) => {
        for (let i of Object.keys(newdata)) {
            newdata[i].disable = false
            newdata[i].level = 100
        }
    }


    const handleFilePick = (e) => {
        let file = e.target.files[0]
        e.target.value = null
        fileReader = new FileReader()
        fileReader.onloadend = handleFileRead(file.type !== 'application/json');
        try {
            fileReader.readAsText(file)
        } catch {
            inputElem.current.value = null
        }

    }

    return (
        <div className="loadSave">
            <input ref={inputElem} style={{display: "none"}} type='file' id='savefileloader'
                   onChange={e => handleFilePick(e)}/>
            <button onClick={() => inputElem.current.click()}
                    data-tip={"Supported file types are<br/>(1) raw NGU save files, and<br/>(2) NGUSav.es JSON files."}
                    data-place="bottom"
            >Import save from file
            </button>
            {simple ? null : <label>Disable unowned<input type="checkbox" checked={disableItems} onChange={() => {
                setDisableItems(!disableItems)
            }}/></label>}
        </div>
    )
}

ImportSaveForm.propTypes = {}
export default ImportSaveForm;
