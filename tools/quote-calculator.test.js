const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'team', 'quote-calculator.html'), 'utf8');
const m = html.match(/\/\* ==CALC-START== \*\/([\s\S]*?)\/\* ==CALC-END== \*\//);
if (!m) { console.error('FAIL: calc block not found'); process.exit(1); }
eval(m[1]);

let pass = 0, fail = 0;
function t(name, got, want, tol = 0.005) {
  const ok = typeof want === 'number' ? Math.abs(got - want) < tol : got === want;
  ok ? pass++ : fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);
}
const ft = (rows, unit) => sqmToSqft(totalSqm(rows, unit));
const D = (w, h, qty) => ({ label: '', type: 'dim', w: String(w), h: String(h), qty: String(qty) });
const A = (a, qty) => ({ label: '', type: 'area', w: String(a), h: '', qty: String(qty) });

// known conversions
t('1 sq m -> sq ft',        ft([A(1, 1)], 'cm'),        10.7639);
t('150 x 90 cm',            ft([D(150, 90, 1)], 'cm'),  14.5313);
t('2 x 1 m, qty 3',         ft([D(2, 1, 3)], 'm'),      64.5835);
t('36 x 48 in = 12 sq ft',  ft([D(36, 48, 1)], 'in'),   12);
t('qty 4 quadruples',       ft([D(100,100,4)], 'cm'),   43.0556);
t('dim + area rows sum',    ft([D(100,100,1), A(2, 2)], 'cm'), 5 * 10.7639104);

// guards -> 0
t('blank row',              ft([D('', '', 1)], 'cm'),   0);
t('missing height',         ft([D(150, '', 1)], 'cm'),  0);
t('zero qty',               ft([D(150, 90, 0)], 'cm'),  0);
t('negative width',         ft([D(-150, 90, 1)], 'cm'), 0);
t('text input',             ft([D('abc', 90, 1)], 'cm'),0);
t('bad row ignored',        ft([D('abc',90,1), D(100,100,1)], 'cm'), 10.7639);
t('area row junk',          ft([A('abc', 1)], 'cm'),    0);

// parsing
t('comma decimal',          ft([D('1,5','1',1)], 'm'),  16.1459);
t('whitespace',             ft([D(' 150 ','90',1)],'cm'),14.5313);

// --- the bug this model exists to prevent: unit switch must not change the total ---
const job = [D(240,210,2), D(120,150,4), D(180,260,1), A(3.5, 2), D('','',1)];
const base = ft(job, 'cm');
const inM  = convertRows(job, 'cm', 'm');
const inIn = convertRows(inM, 'm', 'in');
const back = convertRows(inIn, 'in', 'cm');
t('cm -> m keeps total',       ft(inM, 'm'),  base);
t('m -> in keeps total',       ft(inIn, 'in'), base);
t('round trip keeps total',    ft(back, 'cm'), base);
t('cm 240 -> m reads 2.4',     inM[0].w, '2.4');
t('round trip restores 240',   back[0].w, '240');
t('area row untouched by unit',inM[3].w, '3.5');
t('blank stays blank',         inM[4].w, '');
t('junk stays junk',           convertRows([D('abc',90,1)],'cm','m')[0].w, 'abc');

// formatting
t('fmt thousands', fmt(1234.5678), '1,234.57');
t('fmt zero',      fmt(0), '0.00');
t('trimNum 2.4000', trimNum(2.4), '2.4');
t('trimNum 240',    trimNum(240), '240');



// ---- film cut planning: 60" roll, 30" lane rule ----
console.log('\n--- film plan ---');
const plan = (rows, trim = 0, roll = 30.5, unit = 'cm') => planFilm(rows, unit, trim, roll);
const IN = 2.54;

// a pane 30" or under across shares the width; anything wider owns all 60"
t('29in x 40in pairs (2 panes)',   plan([D(29*IN, 40*IN, 2)]).linearM, 40*IN/100);
t('29in x 40in alone still 1 lane',plan([D(29*IN, 40*IN, 1)]).linearM, 40*IN/100);
t('31in x 40in takes full width',  plan([D(31*IN, 40*IN, 1)]).linearM, 31*IN/100);
t('2x 31in x 40in = 2 full cuts',  plan([D(31*IN, 40*IN, 2)]).fullCuts, 2);
t('2x 29in x 40in = 2 half cuts',  plan([D(29*IN, 40*IN, 2)]).halfCuts, 2);
t('3 half cuts cost 2 lengths',    plan([D(29*IN, 40*IN, 3)]).linearM, 2*40*IN/100);
t('exactly 30in still pairs',      plan([D(30*IN, 40*IN, 2)]).halfCuts, 2);
t('30.1in does not pair',          plan([D(30.1*IN, 40*IN, 2)]).halfCuts, 0);

// orientation is chosen to spend the least film. 40x20 costs the same either way
// (30x40 = 60x20), so the planner takes the shorter run and never strands a lane.
t('40x20 in: 2 panes -> 40 in',    plan([D(40*IN, 20*IN, 2)]).linearM, 40*IN/100);
t('40x20 in: 3 panes -> 60 in',    plan([D(40*IN, 20*IN, 3)]).linearM, 60*IN/100);
t('40x20 in takes full width',     plan([D(40*IN, 20*IN, 2)]).fullCuts, 2);

// seams still handled
t('pane 61x61 in needs a seam',    plan([D(61*IN, 61*IN, 1)]).seamPanes, 1);
t('240x210 cm seams',              plan([D(240,210,1)]).seamPanes, 1);

// trim pushes a pane over the lane threshold, as it must
t('29.5in + 5cm trim goes full',   plan([D(29.5*IN, 40*IN, 1)], 5).fullCuts, 1);

// order arithmetic
t('rolls round up',                plan([D(100,100,4)], 0, 3).rolls, 2);
t('leftover on 3 m rolls',         plan([D(100,100,4)], 0, 3).leftoverM, 2.0);
t('film sqft = length x 60in',     plan([D(100,100,1)]).filmSqft, sqmToSqft(1.524));
t('zero rows -> no film',          plan([D('','',1)]).linearM, 0);
t('qty 0 contributes nothing',     plan([D(100,100,0)]).linearM, 0);
t('area-only row flagged',         plan([A(5,1)]).areaOnlySqm, 5);
t('unit m matches unit cm',        planFilm([D(1,1,1)],'m',0,30.5).linearM, plan([D(100,100,1)]).linearM);
t('film never under net area',     plan([D(100,100,3)]).filmSqm >= plan([D(100,100,3)]).netSqm ? 1 : 0, 1);

// the villa job, end to end
const villa = [D(240,210,2), D(120,150,4), D(180,260,1), A(6.4,1)];
const vp = plan(villa, 5, 30.5);
console.log(`villa: ${vp.linearM.toFixed(1)} m / ${vp.linearFt.toFixed(1)} ft = ${vp.filmSqft.toFixed(2)} sq ft film, ` +
            `${vp.rolls} roll(s), ${vp.wastePct.toFixed(0)}% waste, ${vp.fullCuts} full + ${vp.halfCuts} half cuts, ${vp.seamPanes} seamed`);
t('villa film exceeds glass',      vp.filmSqft > sqmToSqft(vp.netSqm) ? 1 : 0, 1);


// ---- number parsing ----
console.log('\n--- parsing ---');
t('thousands comma 1,500',         num('1,500'), 1500);
t('decimal comma 1,5',             num('1,5'), 1.5);
t('junk 12abc is 0',               num('12abc'), 0);
t('two dots is 0',                 num('1.2.3'), 0);

// ---- trim gives way before a seam ----
console.log('\n--- seam rule ---');
t('150 x 275 cm: one piece',       planFilm([D(150,275,1)],'cm',5,0).seamPanes, 0);
t('150.4 cm still one piece',      planFilm([D(150.4,275,1)],'cm',5,0).seamPanes, 0);
t('151 cm needs a seam',           planFilm([D(151,275,1)],'cm',5,0).seamPanes, 1);
t('147 x 275: 280 cm off the roll', planFilm([D(147,275,1)],'cm',5,0).linearM, 2.8);
t('trim 0: 152.4 fits exactly',    planFilm([D(152.4,200,1)],'cm',0,0).seamPanes, 0);

// ---- paste reader ----
console.log('\n--- paste ---');
const P = parseMeasurements('Hans Berger, Hua Hin\n1. 150x275\n2) 160 X 280\nLiving room door 260 x 275 x2\nBath 60*90 (x3)\nKitchen 1,5 by 2 3 pcs\nTerrace 12 sqm\nThanks!');
t('reads 6 entries',               P.length, 6);
t('skips the name line',           P[0].w + 'x' + P[0].h, '150x275');
t('capital X',                     P[1].h, '280');
t('label kept, number stripped',   P[2].label, 'Living room door');
t('x2 after dims = qty',           P[2].qty, '2');
t('(x3) = qty',                    P[3].qty, '3');
t('decimal comma in paste',        P[4].w, '1.5');
t('3 pcs = qty',                   P[4].qty, '3');
t('sqm line becomes area row',     P[5].type + ':' + P[5].w, 'area:12');

t('280 cm -> in -> cm reads 280', convertRows(convertRows([D(280,180,1)],'cm','in'),'in','cm')[0].w, '280');

// ---- pricing ----
console.log('\n--- price ---');
const po = priceOption(270, 157, 2000);
t('film line',                     po.film, 42390);
t('extras added',                  po.ex, 44390);
t('VAT 7%',                        po.vat, 3107.3);
t('total incl VAT',                po.inc, 47497.3);

// Hans Berger windows 8-11 (Dec 2026): billed 270 sq ft
const hans = [D(280,280,1), D(180,280,1), D(180,280,1), D(160,280,1)];
t('Hans 8-11 bills 270 sq ft',     Math.ceil(planFilm(hans,'cm',5,0).filmSqft - 1e-9), 270);
t('Hans 8-11 all seamed',          planFilm(hans,'cm',5,0).seamPanes, 4);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
