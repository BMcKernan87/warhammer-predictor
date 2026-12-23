/* Remove, undo and rename for things saved in the page's database: army lists, simulations, game records, added
 * mission rules and ungraded forecasts. Removing asks once in place (no browser dialog) and offers Undo, which writes
 * the same document back, until the page is closed. A graded forecast can't be removed: the ledger's hit rate and Brier
 * score would no longer describe every forecast that was tested. Depends on nothing; the page passes its own data. */
(function(root){
  "use strict";
  const COLS={lists:"list",sims:"simulation",games:"game record",missions:"added rules",forecasts:"forecast",local:"imported replay"};
  const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const clone=x=>JSON.parse(JSON.stringify(x));
  const button=(col,id,name)=>`<button type="button" class="lnk" data-saved-remove="${esc(col)}" data-saved-id="${esc(id)}" aria-label="Remove ${esc(COLS[col])}: ${esc(name)}">Remove</button>`;
  const store={};let options=null;
  const canRemove=(col,id)=>!!COLS[col]&&!(col==="forecasts"&&options&&options.graded&&options.graded(id));
  async function remove(col,id){
    if(!canRemove(col,id))throw {message:"a graded forecast stays in the ledger"};
    // replays imported on this device live outside the database
    if(col==="local"){store["local/"+id]=options.local.remove(id);return store["local/"+id];}
    const db=await options.db();if(!db)throw {message:"sign in to claude.ai first"};
    const ref=db.doc(col+"/"+id),snap=await ref.get();
    if(!snap.exists)throw {message:"it is no longer saved"};
    // ask the store as well: the grades may not have reached this page yet
    if(col==="forecasts"&&options.counts){const g=await db.doc("grades/"+id).get();if(g.exists&&options.counts(g.data()))throw {message:"a graded forecast stays in the ledger"};}
    const data=clone(snap.data());
    await ref.delete();
    store[col+"/"+id]=data;options.removed&&options.removed(col,id);
    return data;
  }
  async function restore(col,id){
    const data=store[col+"/"+id];if(!data)throw {message:"nothing to undo"};
    if(col==="local"){options.local.restore(data);delete store["local/"+id];return;}
    const db=await options.db();if(!db)throw {message:"sign in to claude.ai first"};
    await db.doc(col+"/"+id).set(data);delete store[col+"/"+id];options.restored&&options.restored(col,id,data);
  }
  async function rename(id,name){
    const text=String(name||"").trim().slice(0,120);if(!text)throw {message:"give the list a name"};
    const db=await options.db();if(!db)throw {message:"sign in to claude.ai first"};
    const ref=db.doc("lists/"+id),snap=await ref.get();if(!snap.exists)throw {message:"it is no longer saved"};
    await ref.set({...clone(snap.data()),name:text});
  }
  function listsHtml(lists){
    return lists.length?`<ul class="plan">${lists.map(l=>`<li><span data-saved-name="${esc(l.id)}"><b>${esc(l.name)}</b></span> <span class="src">saved ${esc(String(l.saved||"").slice(0,10)||"earlier")}</span>
      <span class="coach-bar"><button type="button" class="lnk" data-saved-load="a" data-saved-id="${esc(l.id)}">Load as Army A</button><button type="button" class="lnk" data-saved-load="b" data-saved-id="${esc(l.id)}">Load as Army B</button><button type="button" class="lnk" data-saved-rename="${esc(l.id)}">Rename</button>${button("lists",l.id,l.name)}</span></li>`).join("")}</ul>`:'<p class="src">No saved lists for this game yet. Use "Save this list" above.</p>';
  }
  const simName=x=>`${x.setup.fa} vs ${x.setup.fb} · ${String(x.created).slice(0,10)}`;
  const simsHtml=sims=>sims.length?`<ul class="plan">${sims.map(x=>`<li>${esc(simName(x))} ${button("sims",x.id,simName(x))}</li>`).join("")}</ul>`:'<p class="src">No saved simulations.</p>';
  function say(html){
    let el=document.getElementById("saved-toast");
    if(!el){el=document.createElement("div");el.id="saved-toast";el.className="saved-toast card";el.setAttribute("role","status");document.body.appendChild(el);}
    el.hidden=false;el.innerHTML=html+' <button type="button" class="lnk" data-saved-close>Close</button>';
  }
  const why=e=>esc(e&&(e.message||e.code)||"unknown error");
  function init(opts){
    options=opts;
    document.addEventListener("click",async e=>{
      const t=e.target.closest&&e.target.closest("[data-saved-remove],[data-saved-yes],[data-saved-no],[data-saved-undo],[data-saved-close],[data-saved-load],[data-saved-rename],[data-saved-ok]");
      if(!t)return;
      const d=t.dataset,box=t.closest(".saved-ask");
      if(d.savedRemove){
        const ask=document.createElement("span");ask.className="saved-ask";
        ask.innerHTML=`Remove this ${esc(COLS[d.savedRemove])}? <button type="button" class="lnk" data-saved-yes>Yes, remove</button> <button type="button" class="lnk" data-saved-no>Keep</button>`;
        ask.dataset.col=d.savedRemove;ask.dataset.id=d.savedId;
        t.hidden=true;t.after(ask);ask.querySelector("[data-saved-no]").focus();
      }else if("savedNo" in d){const b=box.previousElementSibling;box.remove();if(b){b.hidden=false;b.focus();}}
      else if("savedYes" in d){
        const {col,id}=box.dataset;t.disabled=true;
        try{await remove(col,id);say(`Removed the ${esc(COLS[col])}. <button type="button" class="lnk" data-saved-undo="${esc(col+"/"+id)}">Undo</button>`);}
        catch(x){say("Couldn't remove it ("+why(x)+").");const b=box.previousElementSibling;box.remove();if(b)b.hidden=false;}
      }else if(d.savedUndo){
        const i=d.savedUndo.indexOf("/");
        try{await restore(d.savedUndo.slice(0,i),d.savedUndo.slice(i+1));say("Put back.");}catch(x){say("Couldn't put it back ("+why(x)+").");}
      }else if("savedClose" in d)document.getElementById("saved-toast").hidden=true;
      else if(d.savedLoad)options.load(d.savedLoad,d.savedId);
      else if(d.savedRename){
        const at=[...document.querySelectorAll("[data-saved-name]")].find(x=>x.dataset.savedName===d.savedRename);if(!at||at.querySelector("input"))return;
        const was=at.textContent;at.innerHTML='<input type="text" maxlength="120" aria-label="New name for this list"> <button type="button" class="lnk" data-saved-ok>Save name</button>';
        const inp=at.querySelector("input");inp.value=was;inp.focus();inp.select();
        inp.addEventListener("keydown",k=>{if(k.key==="Enter")at.querySelector("[data-saved-ok]").click();if(k.key==="Escape"){at.innerHTML="<b></b>";at.firstChild.textContent=was;}});
      }else if("savedOk" in d){
        const at=t.closest("[data-saved-name]");
        try{await rename(at.dataset.savedName,at.querySelector("input").value);}catch(x){say("Couldn't rename it ("+why(x)+").");}
      }
    });
  }
  const api={init,button,canRemove,remove,restore,rename,listsHtml,simsHtml};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;root.WHSavedItems=api;
})(typeof window!=="undefined"?window:globalThis);
