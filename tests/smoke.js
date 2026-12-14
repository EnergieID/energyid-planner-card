// Run: node tests/smoke.js energyid-planner-card.js
// Smoke test: setConfig before hass must not throw (HA frontend order).
const vm=require('vm'),fs=require('fs');
const src=fs.readFileSync(process.argv[2],'utf8');
class HTMLElement{ attachShadow(){ this.shadowRoot={innerHTML:'',querySelector:()=>null,querySelectorAll:()=>[]}; return this.shadowRoot;} addEventListener(){} dispatchEvent(){} }
const defs={};
const ctx={HTMLElement,customElements:{define:(n,c)=>defs[n]=c,get:n=>defs[n]},window:{customCards:[]},document:{createElement:()=>({})},navigator:{language:'en'},console,Intl,Date,Math,JSON,Object,Array,String,Number,Set,Map,Promise,setTimeout,clearTimeout};
ctx.window.customCards=[]; vm.createContext(ctx); vm.runInContext(src,ctx);
const C=defs['energyid-planner-card']; const c=new C(); if(!c.shadowRoot) c.attachShadow({mode:'open'});
c.setConfig({type:'custom:energyid-planner-card',entity:'sensor.x'});
console.log('setConfig before hass: OK');
