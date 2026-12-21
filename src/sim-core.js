/* Saudi irrigation teaching simulation. All numeric farm parameters are synthetic.
 * The policy interface is deliberately separate from evaluator-only soil/fault truth.
 * Works offline in browsers and Node; no external dependencies.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports) module.exports=api;
  if(root) root.IrrigationSim=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const SCENARIOS=Object.freeze(['normal','missing','stuck','shortage','combined']);
  const CONTROLLERS=Object.freeze(['fixed','sensor','bayes']);
  const DEFAULT_CONFIG=Object.freeze({
    zones:4,stepHours:6,bucketLitres:1000,irrigationEfficiency:.9,
    doseLitres:100,pumpCapacity:400,tankCapacity:1600,initialTank:1000,
    dailyAllowance:700,dailyRefill:650,stressThreshold:.30,targetMoisture:.55,
    excessThreshold:.85,deficitWeight:35,excessWeight:6,overflowWeight:8,
    waterWeight:.0007,initialMoisture:Object.freeze([.60,.55,.62,.58]),
    zoneDepletionFactors:Object.freeze([1,.90,1.10,.95]),
    baseDepletion:.025,temperatureDepletion:.0012,sensorNoise:.025,
    normalLikelihoodSigma:.04,faultLikelihoodSigma:.05,processSpread:.025,
    initialFaultProbability:.02,faultOnProbability:.008,faultOffProbability:.012,
    faultStartDay:6,faultEndDay:23,faultZone:1,stuckReading:.86,
    missingProbability:.45,shortageStartDay:10,shortageEndDay:24,
    shortageRefill:260,shortageAllowance:350
  });
  const METRICS=['waterLitres','stressZoneHours','deficit','violations','infeasibleRequests','meanError'];
  const sum=xs=>xs.reduce((a,b)=>a+b,0);
  const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
  const gaussian=(x,mu,sigma)=>Math.exp(-.5*((x-mu)/sigma)**2)/sigma;
  function configFor(patch){
    const c={...DEFAULT_CONFIG,...(patch||{})};
    c.initialMoisture=Array.from(c.initialMoisture);
    c.zoneDepletionFactors=Array.from(c.zoneDepletionFactors);
    if(c.zones!==4||c.stepHours!==6) throw new Error('This model supports exactly four zones and six-hour steps.');
    for(const key of ['bucketLitres','doseLitres','normalLikelihoodSigma','faultLikelihoodSigma'])
      if(!(c[key]>0&&Number.isFinite(c[key]))) throw new Error('Invalid positive parameter: '+key);
    for(const key of ['pumpCapacity','tankCapacity','initialTank','dailyAllowance','dailyRefill','shortageRefill','shortageAllowance','sensorNoise','processSpread','baseDepletion','temperatureDepletion','deficitWeight','excessWeight','overflowWeight','waterWeight'])
      if(!(c[key]>=0&&Number.isFinite(c[key]))) throw new Error('Invalid non-negative parameter: '+key);
    for(const key of ['irrigationEfficiency','stressThreshold','targetMoisture','excessThreshold','initialFaultProbability','faultOnProbability','faultOffProbability','missingProbability','stuckReading'])
      if(!(c[key]>=0&&c[key]<=1&&Number.isFinite(c[key]))) throw new Error('Invalid unit-interval parameter: '+key);
    if(c.initialTank>c.tankCapacity) throw new Error('Initial tank must fit capacity.');
    if(c.initialMoisture.length!==4||c.zoneDepletionFactors.length!==4) throw new Error('Four values required for zone parameters.');
    if(!c.initialMoisture.every(x=>Number.isFinite(x)&&x>=0&&x<=1)) throw new Error('Initial moisture must be finite and in 0–1.');
    if(!c.zoneDepletionFactors.every(x=>Number.isFinite(x)&&x>0)) throw new Error('Zone depletion factors must be finite and positive.');
    if(!Number.isInteger(c.faultZone)||c.faultZone<0||c.faultZone>3) throw new Error('Fault zone must be an index from 0 to 3.');
    return c;
  }
  function rng(seed){
    let a=seed>>>0;
    return function(){a+=0x6D2B79F5;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};
  }
  function standardNormal(random){return Math.sqrt(-2*Math.log(Math.max(1e-12,random())))*Math.cos(2*Math.PI*random());}
  function normalize(b){
    const total=sum(b);
    if(!(total>0&&Number.isFinite(total))) return b.map(()=>1/b.length);
    return b.map(x=>x/total);
  }
  function initialBelief(mean,c){
    const moisture=normalize(Array.from({length:11},(_,i)=>gaussian(i/10,mean,.085)));
    return Array.from({length:22},(_,i)=>moisture[i%11]*(i<11?1-c.initialFaultProbability:c.initialFaultProbability));
  }
  function addInterpolated(out,moisture,mass,fault){
    const v=clamp(moisture)*10,lo=Math.floor(v),hi=Math.min(10,lo+1),fraction=v-lo;
    out[fault*11+lo]+=mass*(1-fraction);
    out[fault*11+hi]+=mass*fraction;
  }
  function predictBelief(b,action,depletion,c){
    const out=Array(22).fill(0);
    for(let oldFault=0;oldFault<2;oldFault++) for(let i=0;i<11;i++) {
      const mass=b[oldFault*11+i];
      const mean=clamp(i/10+action*c.irrigationEfficiency/c.bucketLitres-depletion);
      for(let newFault=0;newFault<2;newFault++) {
        const p=oldFault===0?(newFault===0?1-c.faultOnProbability:c.faultOnProbability):(newFault===1?1-c.faultOffProbability:c.faultOffProbability);
        addInterpolated(out,mean-c.processSpread,mass*p*.25,newFault);
        addInterpolated(out,mean,mass*p*.50,newFault);
        addInterpolated(out,mean+c.processSpread,mass*p*.25,newFault);
      }
    }
    return normalize(out);
  }
  function updateBelief(b,reading,c){
    if(reading===null||!Number.isFinite(reading)) return b.slice();
    return normalize(b.map((p,i)=>p*(1e-9+gaussian(reading,i<11?(i%11)/10:c.stuckReading,i<11?c.normalLikelihoodSigma:c.faultLikelihoodSigma))));
  }
  function marginal(b){return Array.from({length:11},(_,i)=>({moisture:i/10,probability:b[i]+b[i+11]}));}
  function meanOf(d){return d.reduce((total,x)=>total+x.moisture*x.probability,0);}
  function enumerateActions(c=DEFAULT_CONFIG){
    const plans=[];
    for(let a=0;a<3;a++)for(let b=0;b<3;b++)for(let d=0;d<3;d++)for(let e=0;e<3;e++)
      plans.push([a,b,d,e].map(x=>x*c.doseLitres));
    return plans;
  }
  function objective(c){return {deficitWeight:c.deficitWeight,excessWeight:c.excessWeight,overflowWeight:c.overflowWeight,waterWeight:c.waterWeight,targetMoisture:c.targetMoisture,excessThreshold:c.excessThreshold,horizonSteps:1};}
  function zoneLoss(d,action,depletion,c){
    let loss=c.waterWeight*action;
    for(const x of d){
      // A six-hour lumped water balance: delivered effective water minus demand,
      // followed by explicit drainage and the non-negative storage bound.
      const raw=x.moisture+action*c.irrigationEfficiency/c.bucketLitres-depletion;
      const next=clamp(raw);
      loss+=x.probability*(c.deficitWeight*Math.max(0,c.targetMoisture-next)**2+c.excessWeight*Math.max(0,next-c.excessThreshold)**2+c.overflowWeight*Math.max(0,raw-1)**2);
    }
    return loss;
  }
  function scoreAction(actions,distributions,observation,c=DEFAULT_CONFIG){
    return sum(actions.map((a,z)=>zoneLoss(distributions[z],a,observation.depletionEstimated[z],c)));
  }
  function feasible(actions,obs,c){
    const total=sum(actions);
    return total<=c.pumpCapacity+1e-9&&total<=obs.tank+1e-9&&total<=obs.remainingAllowance+1e-9;
  }
  function optimize(distributions,obs,c=DEFAULT_CONFIG){
    const plans=enumerateActions(c);
    const zoneScores=distributions.map((d,z)=>[0,c.doseLitres,2*c.doseLitres].map(a=>zoneLoss(d,a,obs.depletionEstimated[z],c)));
    let best=null,bestScore=Infinity,feasibleCandidates=0;
    for(const actions of plans){
      if(!feasible(actions,obs,c)) continue;
      feasibleCandidates++;
      const score=sum(actions.map((a,z)=>zoneScores[z][Math.round(a/c.doseLitres)]));
      if(score<bestScore-1e-12||(Math.abs(score-bestScore)<1e-12&&sum(actions)<sum(best||[]))){best=actions;bestScore=score;}
    }
    return {actions:best||[0,0,0,0],score:bestScore,candidates:plans.length,feasibleCandidates};
  }
  function createController(type,config){
    if(!CONTROLLERS.includes(type)) throw new Error('Unknown controller: '+type);
    const c=configFor(config);
    return {type,config:c,beliefs:c.initialMoisture.map(m=>initialBelief(m,c)),lastEstimates:c.initialMoisture.slice()};
  }
  function decide(controller,obs){
    const c=controller.config;
    let distributions,estimates,faultProb=[0,0,0,0];
    if(controller.type==='bayes'){
      controller.beliefs=controller.beliefs.map((b,z)=>{
        const predicted=obs.previousActions?predictBelief(b,obs.previousActions[z],obs.previousDepletion[z],c):b;
        return updateBelief(predicted,obs.readings[z],c);
      });
      distributions=controller.beliefs.map(marginal);
      estimates=distributions.map(meanOf);
      faultProb=controller.beliefs.map(b=>sum(b.slice(11)));
    }else{
      estimates=controller.lastEstimates.map((old,z)=>{
        if(Number.isFinite(obs.readings[z])) return clamp(obs.readings[z]);
        return obs.previousActions?clamp(old+obs.previousActions[z]*c.irrigationEfficiency/c.bucketLitres-obs.previousDepletion[z]):old;
      });
      distributions=estimates.map(moisture=>[{moisture,probability:1}]);
    }
    controller.lastEstimates=estimates.slice();
    let chosen,requestedActions,infeasibleRequest=0;
    if(controller.type==='fixed'){
      // Request 100 L per zone at 00:00 and 12:00. Round-robin order changes daily
      // only when physical enforcement must trim an infeasible request.
      requestedActions=Array(4).fill(obs.hour===0||obs.hour===12?c.doseLitres:0);
      chosen={actions:[0,0,0,0],score:0,candidates:1,feasibleCandidates:1};
      infeasibleRequest=feasible(requestedActions,obs,c)?0:1;
      let available=Math.min(c.pumpCapacity,obs.tank,obs.remainingAllowance);
      for(let i=0;i<4;i++){
        const z=(i+obs.day-1)%4;
        if(requestedActions[z]<=available+1e-9){chosen.actions[z]=requestedActions[z];available-=requestedActions[z];}
      }
      chosen.score=scoreAction(chosen.actions,distributions,obs,c);
    }else{
      chosen=optimize(distributions,obs,c);
      requestedActions=chosen.actions.slice();
    }
    const zones=chosen.actions.map((v,i)=>v>0?'Z'+(i+1)+': '+v+' L':null).filter(Boolean);
    const suspect=faultProb.map((p,i)=>p>.5?'Z'+(i+1):null).filter(Boolean);
    const unavailable=obs.readings.map((r,i)=>r===null?'Z'+(i+1):null).filter(Boolean);
    let explanation=zones.length?'Irrigate '+zones.join(', ')+'.':'Hold irrigation this interval.';
    if(controller.type==='fixed') explanation+=' Fixed timetable; tank, pump and daily allowance still apply.';
    else explanation+=' Lowest expected deficit, excess-water and water-use cost among '+chosen.feasibleCandidates+' feasible plans.';
    if(suspect.length) explanation+=' Suspected stuck-high sensor: '+suspect.join(', ')+'.';
    if(unavailable.length) explanation+=' Missing readings: '+unavailable.join(', ')+'; use prediction.';
    if(infeasibleRequest) explanation+=' Scheduled request was trimmed to physical limits.';
    return {...chosen,estimates,faultProb,requestedActions,infeasibleRequest,beliefs:controller.type==='bayes'?controller.beliefs.map(b=>b.slice()):[],objective:objective(c),explanation};
  }
  function estimatedDepletion(temperature,c){return c.zoneDepletionFactors.map(f=>Math.max(.008,c.baseDepletion+c.temperatureDepletion*(temperature-28))*f);}
  function isShortage(scenario,day,c){return (scenario==='shortage'||scenario==='combined')&&day>=c.shortageStartDay&&day<=c.shortageEndDay;}
  function publicSupply(scenario,day,c){return isShortage(scenario,day,c)?{refill:c.shortageRefill,allowance:c.shortageAllowance}:{refill:c.dailyRefill,allowance:c.dailyAllowance};}
  function disturbances(seed,steps,c){
    const random=rng(seed);
    const initial=c.initialMoisture.map(m=>clamp(m+standardNormal(random)*.015));
    const sequence=[];
    for(let step=0;step<steps;step++){
      const slot=step%4;
      const temperature=[31,35,42,37][slot]+2*Math.sin(step/4/7)+standardNormal(random)*1.2;
      const estimated=estimatedDepletion(temperature,c);
      // Draw every channel every tick, regardless of scenario or controller.
      sequence.push({temperature,estimated,depletion:estimated.map(x=>x*clamp(1+standardNormal(random)*.10,.7,1.3)),noise:Array.from({length:4},()=>standardNormal(random)),missing:Array.from({length:4},()=>random())});
    }
    return {initial,sequence};
  }
  function simulate(options={}){
    const scenario=options.scenario||'stuck',seed=options.seed===undefined?7:options.seed,days=options.days===undefined?30:options.days,c=configFor(options.config);
    if(!SCENARIOS.includes(scenario)) throw new Error('Unknown scenario: '+scenario);
    if(!Number.isInteger(days)||days<1||days>365) throw new Error('Days must be an integer from 1 to 365.');
    if(!Number.isInteger(seed)) throw new Error('Seed must be an integer.');
    const steps=days*4,data=disturbances(seed,steps,c),traces={},metrics={};
    for(const type of CONTROLLERS){
      const controller=createController(type,c),frames=[];
      let actual=data.initial.slice(),tank=c.initialTank,remainingAllowance=0,previousActions=null,previousDepletion=null;
      let waterLitres=0,stressZoneHours=0,deficit=0,violations=0,infeasibleRequests=0,error=0;
      for(let step=0;step<steps;step++){
        const day=Math.floor(step/4)+1,hour=(step%4)*6,dist=data.sequence[step],supply=publicSupply(scenario,day,c);
        let refillLitres=0,overflowLitres=0;
        if(hour===0){
          remainingAllowance=supply.allowance;
          refillLitres=supply.refill;
          overflowLitres=Math.max(0,tank+refillLitres-c.tankCapacity);
          tank=Math.min(c.tankCapacity,tank+refillLitres);
        }
        const activeWindow=day>=c.faultStartDay&&day<=c.faultEndDay;
        const faultActive=actual.map((_,z)=>activeWindow&&(scenario==='stuck'||scenario==='combined')&&z===c.faultZone);
        const readings=actual.map((m,z)=>{
          const missing=activeWindow&&(scenario==='missing'||scenario==='combined')&&dist.missing[z]<c.missingProbability&&(scenario!=='combined'||z!==c.faultZone);
          if(missing) return null;
          return clamp(faultActive[z]?c.stuckReading+dist.noise[z]*.004:m+dist.noise[z]*c.sensorNoise);
        });
        // Only these public fields cross into a controller. No truth, fault labels,
        // random generator, seed, next disturbance or evaluator object is supplied.
        const observation={step,day,hour,readings:readings.slice(),temperature:dist.temperature,depletionEstimated:dist.estimated.slice(),tank,remainingAllowance,
          previousActions:previousActions&&previousActions.slice(),previousDepletion:previousDepletion&&previousDepletion.slice(),
          schedule:{stepsUntilRefill:4-step%4,nextRefillLitres:publicSupply(scenario,day+1,c).refill}};
        const decision=decide(controller,observation),actions=decision.actions.slice(),used=sum(actions),tankBefore=tank,actualBefore=actual.slice();
        const constraintViolations=feasible(actions,observation,c)?0:1;
        if(constraintViolations) throw new Error('Controller emitted an infeasible action.');
        tank-=used;remainingAllowance-=used;
        const drainageLitres=[],unmetDemand=[];
        actual=actual.map((m,z)=>{
          const raw=m+actions[z]*c.irrigationEfficiency/c.bucketLitres-dist.depletion[z];
          drainageLitres.push(Math.max(0,raw-1)*c.bucketLitres);
          unmetDemand.push(Math.max(0,-raw)*c.bucketLitres);
          return clamp(raw);
        });
        waterLitres+=used;violations+=constraintViolations;infeasibleRequests+=decision.infeasibleRequest;
        stressZoneHours+=actual.filter(m=>m<c.stressThreshold).length*c.stepHours;
        deficit+=sum(actual.map(m=>Math.max(0,c.stressThreshold-m)))*c.stepHours;
        error+=sum(decision.estimates.map((m,z)=>Math.abs(m-actualBefore[z])));
        frames.push({step,day,hour,actual:actual.slice(),actualBefore,readings,estimates:decision.estimates.slice(),faultProb:decision.faultProb.slice(),actions,requestedActions:decision.requestedActions,
          tankBefore,tankAfter:tank,remainingAllowance,waterTotal:waterLitres,stressHoursTotal:stressZoneHours,temperature:dist.temperature,explanation:decision.explanation,
          faultActive,candidates:decision.candidates,feasibleCandidates:decision.feasibleCandidates,beliefs:decision.beliefs,
          depletionEstimated:dist.estimated.slice(),depletionActual:dist.depletion.slice(),refillLitres,overflowLitres,drainageLitres,unmetDemand,
          constraintViolations,infeasibleRequest:decision.infeasibleRequest,deficitTotal:deficit});
        previousActions=actions;previousDepletion=dist.estimated.slice();
      }
      traces[type]=frames;
      metrics[type]={waterLitres,stressZoneHours,deficit,violations,infeasibleRequests,meanError:error/(steps*4)};
    }
    return {config:c,scenario,seed,days,stepHours:c.stepHours,traces,metrics};
  }
  function stats(values){
    const mean=sum(values)/values.length;
    return {mean,sd:values.length>1?Math.sqrt(sum(values.map(x=>(x-mean)**2))/(values.length-1)):0,min:Math.min(...values),max:Math.max(...values)};
  }
  function evaluate(options={}){
    const seeds=options.seeds===undefined?20:options.seeds,days=options.days===undefined?30:options.days;
    if(!Number.isInteger(seeds)||seeds<1||seeds>1000) throw new Error('Seeds must be an integer from 1 to 1000.');
    const runs=[],summary={},paired={};
    for(const scenario of SCENARIOS){
      summary[scenario]={};paired[scenario]={};
      const scenarioRuns=[];
      for(let seed=1;seed<=seeds;seed++){
        const result=simulate({scenario,seed,days,config:options.config});
        for(const controller of CONTROLLERS){const run={scenario,seed,controller,...result.metrics[controller]};runs.push(run);scenarioRuns.push(run);}
      }
      for(const controller of CONTROLLERS){
        const selected=scenarioRuns.filter(r=>r.controller===controller);
        summary[scenario][controller]=Object.fromEntries(METRICS.map(metric=>[metric,stats(selected.map(r=>r[metric]))]));
      }
      for(const baseline of ['sensor','fixed']){
        const differences={};
        for(const metric of METRICS){
          const values=[];
          for(let seed=1;seed<=seeds;seed++) values.push(scenarioRuns.find(r=>r.seed===seed&&r.controller==='bayes')[metric]-scenarioRuns.find(r=>r.seed===seed&&r.controller===baseline)[metric]);
          differences[metric]=stats(values);
        }
        paired[scenario][baseline==='sensor'?'bayesMinusSensor':'bayesMinusFixed']=differences;
      }
    }
    return {metadata:{seeds,seedValues:Array.from({length:seeds},(_,i)=>i+1),days,scenarios:SCENARIOS.slice(),controllers:CONTROLLERS.slice(),assumptions:configFor(options.config),units:{waterLitres:'litres delivered',stressZoneHours:'zone-hours; end-of-step moisture below threshold',deficit:'relative-moisture deficit × zone-hours',violations:'executed infeasible plans',infeasibleRequests:'requested plans trimmed to limits',meanError:'mean absolute start-of-step relative-moisture error'},synthetic:true},summary,paired,runs};
  }
  return Object.freeze({simulate,evaluate,DEFAULT_CONFIG,SCENARIOS,CONTROLLERS,createController,decide,enumerateActions,scoreAction,optimize,predictBelief,updateBelief});
});
