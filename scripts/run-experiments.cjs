const fs=require('node:fs');
const path=require('node:path');
const sim=require('../src/sim-core.js');
const result=sim.evaluate({seeds:20,days:30});
const out=path.join(__dirname,'..','results');
fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,'summary.json'),JSON.stringify(result,null,2)+'\n');
const columns=['scenario','seed','controller','waterLitres','stressZoneHours','deficit','violations','infeasibleRequests','meanError'];
fs.writeFileSync(path.join(out,'runs.csv'),columns.join(',')+'\n'+result.runs.map(row=>columns.map(k=>row[k]).join(',')).join('\n')+'\n');
fs.writeFileSync(path.join(out,'demo-seed7-stuck.json'),JSON.stringify(sim.simulate({scenario:'stuck',seed:7,days:30}),null,2)+'\n');
fs.writeFileSync(path.join(out,'summary-browser.js'),'/* Measured synthetic experiment results; regenerate with run-experiments.cjs. */\nwindow.IRRIGATION_RESULTS = '+JSON.stringify(result)+';\n');
for(const scenario of sim.SCENARIOS){
  const s=result.summary[scenario];
  console.log(scenario+': '+sim.CONTROLLERS.map(c=>c+' '+s[c].waterLitres.mean.toFixed(0)+' L / '+s[c].stressZoneHours.mean.toFixed(1)+' stress zone-hours').join(' | '));
}
console.log('Saved '+result.runs.length+' measured controller-runs (20 seeds × 5 scenarios × 3 controllers).');
