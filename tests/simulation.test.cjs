const test = require('node:test');
const assert = require('node:assert/strict');
const sim = require('../src/sim-core.js');

test('seeded episodes are deterministic and controllers receive paired weather', () => {
  const a = sim.simulate({scenario:'combined',seed:3,days:5});
  assert.deepEqual(a,sim.simulate({scenario:'combined',seed:3,days:5}));
  assert.notDeepEqual(a,sim.simulate({scenario:'combined',seed:4,days:5}));
  for(let t=0;t<a.traces.bayes.length;t++) {
    assert.equal(a.traces.fixed[t].temperature,a.traces.bayes[t].temperature);
    assert.equal(a.traces.sensor[t].temperature,a.traces.bayes[t].temperature);
    assert.deepEqual(a.traces.sensor[t].depletionActual,a.traces.bayes[t].depletionActual);
  }
  assert.deepEqual(a.traces.fixed[0].actualBefore,a.traces.bayes[0].actualBefore);
});

test('all delivered plans conserve tank and soil water and respect physical limits', () => {
  for(const scenario of sim.SCENARIOS) {
    const r=sim.simulate({scenario,seed:7,days:30});
    for(const frames of Object.values(r.traces)) for(const f of frames) {
      const used=f.actions.reduce((a,b)=>a+b,0);
      assert.ok(Math.abs(f.tankBefore-used-f.tankAfter)<1e-8);
      assert.ok(f.tankAfter>=-1e-8 && f.tankAfter<=r.config.tankCapacity+1e-8);
      assert.ok(f.remainingAllowance>=-1e-8);
      assert.ok(used<=r.config.pumpCapacity+1e-8);
      assert.equal(f.constraintViolations,0);
      for(let z=0;z<4;z++) {
        const expected=Math.max(0,Math.min(1,f.actualBefore[z]+f.actions[z]*r.config.irrigationEfficiency/r.config.bucketLitres-f.depletionActual[z]));
        assert.ok(Math.abs(expected-f.actual[z])<1e-8);
        assert.ok(f.actual[z]>=0 && f.actual[z]<=1);
      }
    }
  }
});

test('missing readings skip evidence update and beliefs stay normalized', () => {
  const cfg={...sim.DEFAULT_CONFIG};
  const state=sim.createController('bayes',cfg);
  const obs={step:0,day:1,hour:0,readings:[null,null,null,null],temperature:35,depletionEstimated:[.04,.04,.04,.04],tank:1000,remainingAllowance:700,previousActions:null,previousDepletion:null};
  const prior=state.beliefs.map(x=>x.slice());
  const result=sim.decide(state,obs);
  assert.deepEqual(state.beliefs,prior);
  for(const b of result.beliefs) assert.ok(Math.abs(b.reduce((a,x)=>a+x,0)-1)<1e-10);
  const episode=sim.simulate({scenario:'missing',seed:7,days:30});
  assert.ok(episode.traces.bayes.some(f=>f.readings.includes(null)));
  for(const f of episode.traces.bayes) for(const b of f.beliefs) {
    assert.ok(b.every(x=>Number.isFinite(x)&&x>=0));
    assert.ok(Math.abs(b.reduce((a,x)=>a+x,0)-1)<1e-9);
  }
});

test('zero budgets prevent irrigation and optimizer enumerates all 81 plans', () => {
  const r=sim.simulate({scenario:'normal',seed:2,days:3,config:{dailyAllowance:0}});
  for(const c of ['fixed','sensor','bayes']) assert.equal(r.metrics[c].waterLitres,0);
  for(const f of r.traces.bayes) { assert.equal(f.candidates,81); assert.equal(f.feasibleCandidates,1); }
  assert.ok(r.metrics.fixed.infeasibleRequests>0);
});

test('policy ignores evaluator truth, injected faults, future weather and random seed', () => {
  const obs={step:0,day:1,hour:0,readings:[.45,.75,.35,.52],temperature:38,depletionEstimated:[.04,.04,.04,.04],tank:600,remainingAllowance:500,previousActions:null,previousDepletion:null};
  for(const kind of ['fixed','sensor','bayes']) {
    const a=sim.decide(sim.createController(kind),obs);
    const b=sim.decide(sim.createController(kind),{...obs,actual:[0,0,0,0],faultActive:[true,true,true,true],futureWeather:[99,99],seed:999});
    assert.deepEqual(a,b);
  }
});

test('sensor and Bayesian controller use identical constraints and loss function', () => {
  const cfg={...sim.DEFAULT_CONFIG};
  const obs={step:0,day:1,hour:0,readings:[.4,.4,.4,.4],temperature:35,depletionEstimated:[.04,.04,.04,.04],tank:300,remainingAllowance:250,previousActions:null,previousDepletion:null};
  const sensor=sim.decide(sim.createController('sensor'),obs);
  const bayes=sim.decide(sim.createController('bayes'),obs);
  assert.deepEqual(sensor.objective,bayes.objective);
  assert.equal(sensor.feasibleCandidates,bayes.feasibleCandidates);
  const distributions=Array.from({length:4},()=>[{moisture:.4,probability:1}]);
  const selected=sim.optimize(distributions,obs,cfg);
  assert.deepEqual(sensor.actions,selected.actions);
  assert.equal(sensor.score,sim.scoreAction(sensor.actions,distributions,obs,cfg));
});

test('evaluation reports all paired runs and computes summary from measured metrics', () => {
  const r=sim.evaluate({seeds:2,days:2});
  assert.equal(r.runs.length,30);
  const vals=r.runs.filter(x=>x.scenario==='normal'&&x.controller==='bayes').map(x=>x.waterLitres);
  assert.equal(r.summary.normal.bayes.waterLitres.mean,(vals[0]+vals[1])/2);
  assert.ok(Number.isFinite(r.paired.combined.bayesMinusSensor.stressZoneHours.mean));
});

test('refill, drainage, dry-soil demand and daily budgets reconcile across intervals', () => {
  const r=sim.simulate({scenario:'combined',seed:2,days:30});
  for(const [controller,frames] of Object.entries(r.traces)) {
    let previousTank=r.config.initialTank,delivered=0;
    for(const f of frames){
      if(f.hour===0) delivered=0;
      delivered+=f.actions.reduce((a,b)=>a+b,0);
      const dailyCap=f.day>=10&&f.day<=24?r.config.shortageAllowance:r.config.dailyAllowance;
      assert.ok(delivered<=dailyCap+1e-8);
      assert.ok(Math.abs(dailyCap-delivered-f.remainingAllowance)<1e-8);
      assert.ok(Math.abs(previousTank+f.refillLitres-f.overflowLitres-f.tankBefore)<1e-8);
      for(let z=0;z<4;z++) {
        const volume=f.actualBefore[z]*r.config.bucketLitres+f.actions[z]*r.config.irrigationEfficiency-f.depletionActual[z]*r.config.bucketLitres-f.drainageLitres[z]+f.unmetDemand[z];
        assert.ok(Math.abs(volume-f.actual[z]*r.config.bucketLitres)<1e-8);
      }
      previousTank=f.tankAfter;
    }
    assert.equal(frames.at(-1).waterTotal,r.metrics[controller].waterLitres);
    assert.equal(frames.at(-1).stressHoursTotal,r.metrics[controller].stressZoneHours);
  }
});

test('browser global exposes the same deterministic engine without external packages', () => {
  const vm=require('node:vm'),fs=require('node:fs');
  const context={};
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/sim-core.js'),'utf8'),context);
  assert.equal(typeof context.IrrigationSim.simulate,'function');
  assert.equal(JSON.stringify(context.IrrigationSim.simulate({days:2,seed:1})),JSON.stringify(sim.simulate({days:2,seed:1})));
});

test('invalid physical values are rejected instead of creating impossible trajectories', () => {
  for(const config of [{dailyAllowance:-1},{irrigationEfficiency:2},{missingProbability:-.1},{initialTank:2000},{faultZone:9},{initialMoisture:[.5,.5,NaN,.5]}])
    assert.throws(()=>sim.simulate({config,days:1}));
});
