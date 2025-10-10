import { WebsimSocket } from "@websim/websim-socket";

// rate-limit queue + retry to avoid "Rate limit exceeded"
const __rlq = []; let __active = 0; const __limit = 2;
function __sleep(ms){ return new Promise(r=>setTimeout(r,ms)); }
async function __run(){ if(__active>=__limit||!__rlq.length) return; __active++; const {job,res,rej}=__rlq.shift();
  try { res(await job()); } catch(e){ rej(e); } finally { __active--; setTimeout(__run, 650); } }
function __enqueue(job){ return new Promise((res,rej)=>{ __rlq.push({job,res,rej}); __run(); }); }
async function __withRetry(fn, tries=5, base=800){
  for(let i=0;i<tries;i++){ try{ return await fn(); } catch(e){ const msg=e?.message||e?.toString()||''; if(!/rate limit/i.test(msg)&&i>1) throw e; await __sleep(base*Math.pow(1.6,i)); } }
  throw new Error('Failed after retries');
}

export const room = new WebsimSocket({
  schema: {
    project: {
      id: "text", movieTitle: "text", plot: "text", genreIdea: "text",
      eraSetting: "text", photoStyle: "text", minutesToExtract: "integer",
      zipFileUrl: "text", characterProfiles: "jsonb", extrasProfiles: "jsonb",
      finalScript: "text", created_at: "timestamptz"
    }
  }
});

(function __wrapWebsim(){
  if(!window.websim) return setTimeout(__wrapWebsim, 100);
  window.wsChat = (args)=>__enqueue(()=>__withRetry(()=>websim.chat.completions.create(args)));
  window.wsImageGen = (args)=>__enqueue(()=>__withRetry(()=>websim.imageGen(args)));
})();

window.addEventListener('unhandledrejection', (e)=>{
  const msg = e?.reason?.message || e?.reason?.toString() || '';
  if(/rate limit/i.test(msg)){ console.warn('Rate limit hit; queued with backoff.'); e.preventDefault(); }
});

export const wsChat = (...a)=>window.wsChat?.(...a);
export const wsImageGen = (...a)=>window.wsImageGen?.(...a);