// tgpan-worker: Telegram-backed personal file drive on Cloudflare Pages
// Required env: TG_TOKEN (secret), TG_CHAT_ID, AUTH_USER, AUTH_PASSWORD (secret)
// Required binding: D1 database as DB
const auth=(req,env)=>!!env.AUTH_USER&&!!env.AUTH_PASSWORD&&req.headers.get("x-user")===env.AUTH_USER&&req.headers.get("x-auth")===env.AUTH_PASSWORD;
function code(n=4){const c="abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";let s="";const a=new Uint8Array(n);crypto.getRandomValues(a);for(const b of a)s+=c[b%c.length];return s;}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st,headers:{"content-type":"application/json","cache-control":"no-store"}});
async function ensureDB(env){
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS files(code TEXT PRIMARY KEY,name TEXT,size INTEGER,created INTEGER,expires INTEGER,once INTEGER,pw TEXT,pending INTEGER)").run();
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS chunks(code TEXT,idx INTEGER,file_id TEXT,message_id INTEGER,size INTEGER,PRIMARY KEY(code,idx))").run();
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS misses(ip TEXT,ts INTEGER)").run();
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS folders(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT,created INTEGER)").run();
 try{await env.DB.prepare("ALTER TABLE files ADD COLUMN folder_id INTEGER DEFAULT 0").run();}catch(e){}
 try{await env.DB.prepare("ALTER TABLE files ADD COLUMN chunk_count INTEGER DEFAULT 0").run();}catch(e){}
 try{await env.DB.prepare("ALTER TABLE chunks ADD COLUMN file_path TEXT").run();}catch(e){}
 try{await env.DB.prepare("ALTER TABLE chunks ADD COLUMN file_path_ts INTEGER DEFAULT 0").run();}catch(e){}
}
async function tg(env,method,opts={}){
 const r=await fetch("https://api.telegram.org/bot"+env.TG_TOKEN+"/"+method,opts);
 const d=await r.json().catch(()=>({ok:false,description:"bad telegram response"}));
 if(!d.ok)throw new Error("telegram: "+(d.description||r.status));
 return d.result;
}
async function deleteFile(env,row){
 const ch=await env.DB.prepare("SELECT message_id FROM chunks WHERE code=?").bind(row.code).all();
 if(env.TG_TOKEN&&env.TG_CHAT_ID){
  await Promise.all(ch.results.map(c=>tg(env,"deleteMessage",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({chat_id:env.TG_CHAT_ID,message_id:c.message_id})}).catch(()=>{})));
 }
 await env.DB.prepare("DELETE FROM chunks WHERE code=?").bind(row.code).run();
 await env.DB.prepare("DELETE FROM files WHERE code=?").bind(row.code).run();
}
const page=`<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>tgpan</title><style>
*{box-sizing:border-box}html,body{width:100%;max-width:100%;overflow-x:hidden}body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,"PingFang SC","Microsoft YaHei",sans-serif;background:#eef1f5;color:#1f2937;margin:0}
header{background:#243447;color:#fff;position:sticky;top:0;z-index:10;box-shadow:0 1px 6px rgba(0,0,0,.25);width:100%}
.nav{width:100%;max-width:1100px;margin:0 auto;padding:12px 16px;display:flex;align-items:center;gap:12px}
.logo{width:38px;height:38px;border-radius:10px;background:#0ea5b7;display:flex;align-items:center;justify-content:center;flex:none}
.logo svg{width:22px;height:22px;fill:#fff}
.nav .sp{flex:1}.who{font-size:14px;color:#dbe6f2;display:none;align-items:center;gap:10px}
.btn{cursor:pointer;border:none;border-radius:9px;background:#0ea5b7;color:#fff;font-size:15px;padding:11px 18px;min-height:44px}
.btn:hover{background:#0b8b9b}.btn.ghost{background:transparent;border:1px solid #5b718c;color:#e6eef7;padding:8px 14px;min-height:38px}
.btn.alt{background:#e2e8f0;color:#243447}.btn.danger{background:#fee2e2;color:#b91c1c}.btn.sm{padding:8px 13px;min-height:38px;font-size:14px}
.wrap{width:100%;max-width:1100px;margin:0 auto;padding:26px 16px 60px}
#app{width:100%;min-width:0}
.card{background:#fff;border-radius:14px;box-shadow:0 1px 4px rgba(15,35,60,.08);padding:22px;margin:16px 0;width:100%;min-width:0}
.usageRow{display:flex;justify-content:space-between;gap:6px 16px;flex-wrap:wrap;font-size:14px;color:#555;line-height:1.5}
.usageRow span{min-width:0;overflow-wrap:anywhere}
#usageText{white-space:nowrap}
#loginCard{max-width:420px;margin:56px auto}
#loginCard h2{margin:0 0 4px;font-size:21px}#loginCard p{margin:0 0 18px;color:#64748b;font-size:14px}
label{display:block;font-size:13px;color:#64748b;margin:12px 0 5px}
input,select{width:100%;font-size:16px;padding:12px;border:1px solid #cbd5e1;border-radius:9px;background:#fff;color:#1f2937;min-height:46px}
input:focus,select:focus{outline:2px solid #0ea5b7;border-color:transparent}
#loginCard .btn{width:100%;margin-top:20px;font-size:16px}
.err{color:#b91c1c;font-size:14px;min-height:20px;margin-top:10px;text-align:center}
#drop{border:2px dashed #9db4c8;border-radius:16px;background:#f8fafc;padding:52px 18px;text-align:center;cursor:pointer;transition:.15s;width:100%;min-width:0}
#drop:hover,#drop.over{border-color:#0ea5b7;background:#ecfeff}
#drop svg{width:56px;height:56px;fill:#0ea5b7}
#drop .big{font-size:18px;font-weight:600;margin:12px 0 4px}
#drop .sub{color:#64748b;font-size:14px;margin-bottom:18px}
.opts{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px}
.opts>div{min-width:0}
.opts label{margin-top:0}
.sec{display:flex;align-items:center;gap:10px;margin:26px 2px 4px;flex-wrap:wrap;width:100%}
.sec h3{margin:0;font-size:17px}.sec .sp{flex:1}
.up{border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;margin:10px 0;background:#fff;word-break:break-all}
.up .nm{font-weight:600}.up .st{color:#64748b;font-size:13px;margin-top:3px}
.bar{height:10px;background:#e2e8f0;border-radius:6px;overflow:hidden;margin-top:10px}
.bar i{display:block;height:100%;width:0;background:#0ea5b7;border-radius:6px;transition:width .2s}
.up a{color:#0284c7}
#files{display:flex;flex-direction:column;gap:10px;padding:10px}
.frow{display:flex;flex-direction:column;gap:6px;width:100%;min-width:0;box-sizing:border-box;padding:14px 16px;border:1px solid #eef2f7;border-radius:12px;background:#fff}
.frow .nm{font-weight:600;font-size:16px;line-height:1.45;word-break:break-all;overflow-wrap:anywhere}
.frow .nm a{color:#1f2937;text-decoration:none}.frow .nm a:hover{color:#0284c7}
.frow .meta{color:#64748b;font-size:13px;line-height:1.6;word-break:break-all;overflow-wrap:anywhere}
.frow .sz{color:#475569;font-size:14px;white-space:nowrap}
.frow .ex{color:#64748b;font-size:13px}
.tag{display:inline-block;background:#ecfeff;color:#0e7490;border-radius:20px;padding:1px 9px;font-size:12px;margin-left:6px;vertical-align:1px}
.acts{display:flex;gap:8px;flex-wrap:wrap;min-width:0;width:100%;margin-top:4px}
.acts .btn{flex:0 1 auto;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box}.acts .moveSel{flex:1 1 140px;min-width:0}
.empty{text-align:center;color:#94a3b8;padding:34px 0}
#toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%) translateY(80px);background:#243447;color:#fff;padding:12px 22px;border-radius:24px;font-size:14px;transition:.25s;opacity:0;z-index:20;max-width:90vw;text-align:center}
#toast.show{transform:translateX(-50%);opacity:1}
.layout{display:grid;grid-template-columns:220px minmax(0,1fr);gap:16px;align-items:start;width:100%;min-width:0}
.layout>*{min-width:0}
.side{background:#fff;border-radius:14px;box-shadow:0 1px 4px rgba(15,35,60,.08);padding:14px 10px;width:100%;min-width:0}
.side h4{margin:2px 8px 10px;font-size:14px;color:#64748b}
.fitem{display:flex;align-items:center;gap:8px;width:100%;text-align:left;border:none;background:none;cursor:pointer;padding:10px;border-radius:9px;font-size:15px;color:#1f2937}
.fitem:hover{background:#f1f5f9}.fitem.on{background:#ecfeff;color:#0e7490;font-weight:600}
.fitem .cnt{margin-left:auto;font-size:12px;color:#94a3b8;white-space:nowrap}
.fitem .ic{flex:none}
#folderList{display:flex;flex-direction:column;gap:2px;width:100%}
.toolbar{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:0 0 12px}
.toolbar input{flex:1;min-width:160px}.toolbar select{width:auto;min-width:130px}
.crumb{font-size:14px;color:#64748b;margin:0 2px 10px}.crumb b{color:#1f2937}
.moveSel{width:auto;min-width:110px;padding:8px;font-size:14px;min-height:38px}
.folderOps{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
@media(max-width:768px){.layout{grid-template-columns:minmax(0,1fr)}.side{padding:10px}.side h4{display:block}
#folderList{display:flex;flex-direction:column;gap:2px;width:100%}
.fitem{width:100%;flex:none;border:none;border-radius:9px;padding:12px 10px;white-space:normal;text-align:left}
.fitem .cnt{margin-left:auto}
.fitem.on{background:#ecfeff;color:#0e7490}
.folderOps{margin-top:8px}.folderOps .btn{flex:1}
.toolbar{flex-wrap:nowrap}.toolbar input{flex:1 1 auto;min-width:0}.toolbar select{flex:0 1 42%;min-width:0;width:auto}}
@media(max-width:640px){.opts{grid-template-columns:minmax(0,1fr)}.wrap{padding:16px 12px 48px}.nav{padding:10px 12px}#drop{padding:40px 14px}.card{padding:18px 16px}
.usageRow{flex-direction:column;gap:2px}#usageText{white-space:normal}
#files{padding:8px}.frow{padding:13px 12px}
.acts .btn{flex:1 1 0}.acts .moveSel{flex:1 1 100%;width:100%;min-width:0;order:3}
#loginCard{margin:28px auto;max-width:100%}}
@media(max-width:420px){.toolbar{flex-direction:column;align-items:stretch}.toolbar select{flex:none;width:100%}
.sec .btn{flex:1}.who{gap:6px}.btn.ghost{padding:8px 10px}}
</style></head><body>
<header><div class="nav">
<div class="logo"><svg viewBox="0 0 24 24"><path d="M12 3l5 5h-3v6h-4V8H7l5-5zM5 18h14v3H5z"/></svg></div>
<div class="sp"></div>
<div class="who" id="who"><span id="whoName"></span><button class="btn ghost" id="logoutBtn">退出登录</button></div>
</div></header>
<div class="wrap">
<div class="card" id="loginCard">
<h2>登录</h2><p>登录后即可上传和管理文件</p>
<label>账号</label><input id="user" autocomplete="username" placeholder="账号">
<label>密码</label><input id="pw" type="password" autocomplete="current-password" placeholder="密码">
<button class="btn" id="loginBtn">登 录</button>
<div class="err" id="loginErr"></div>
</div>
<div id="app" hidden>
<div id="drop">
<svg viewBox="0 0 24 24"><path d="M19 18H7a5 5 0 1 1 .9-9.92A6 6 0 0 1 19.5 10 4.5 4.5 0 0 1 19 18zM12 11l-3.5 3.5h2.5V19h2v-4.5h2.5L12 11z"/></svg>
<div class="big">拖放文件到此处</div>
<div class="sub">或点击下方按钮选择文件，可多选 · 存储于 Telegram，不限容量</div><div class="sub" id="upTarget" style="margin-top:-10px;color:#0e7490"></div>
<button class="btn" type="button">选择文件上传</button>
</div>
<input id="file" type="file" multiple hidden>
<div class="card"><div class="opts">
<div><label>上传到文件夹</label><select id="upFolder"><option value="0">未分类</option></select></div>
<div><label>过期时间</label><select id="exp"><option value="0">永不过期</option><option value="3600">1 小时</option><option value="86400">1 天</option><option value="604800">7 天</option><option value="2592000">30 天</option></select></div>
<div><label>一次性下载</label><select id="once"><option value="0">否</option><option value="1">是，下完即删</option></select></div>
<div><label>下载密码（可选）</label><input id="dlpw" placeholder="不填则无"></div>
</div></div>
<div id="msg"></div>
<div class="card" style="margin-top:16px"><div class="usageRow"><span>已存文件总大小（Telegram 存储，不限容量）</span><span id="usageText">计算中…</span></div></div>
<div class="sec"><h3>我的文件</h3><div class="sp"></div><button class="btn alt sm" id="newFolderBtn">＋ 新建文件夹</button><button class="btn alt sm" id="refreshBtn">刷新列表</button></div>
<div class="layout">
<div class="side"><h4>文件夹</h4><div id="folderList"><div class="empty" style="padding:14px 0">加载中…</div></div>
<div class="folderOps" id="folderOps"></div></div>
<div>
<div class="crumb" id="crumb"></div>
<div class="toolbar"><input id="search" placeholder="搜索文件名…">
<select id="sort"><option value="time">按时间（新→旧）</option><option value="timeAsc">按时间（旧→新）</option><option value="size">按大小（大→小）</option><option value="sizeAsc">按大小（小→大）</option><option value="name">按名称</option></select></div>
<div class="card" style="padding:6px 0;margin:0" id="filesCard"><div id="files"><div class="empty">加载中…</div></div></div>
</div></div>
</div>
</div>
<div id="toast"></div>
<script>
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let cred=null;let allFiles=[],folders=[],curFolder="all",upFolderId=0,upOverride=false;
try{cred=JSON.parse(localStorage.getItem("tg-cred")||"null")}catch(e){}
const H=()=>({"x-user":cred.user,"x-auth":cred.pw});
let toastT;function toast(t){const el=$("toast");el.textContent=t;el.classList.add("show");clearTimeout(toastT);toastT=setTimeout(()=>el.classList.remove("show"),2200)}
async function copyText(t){try{await navigator.clipboard.writeText(t);return true}catch(e){const ta=document.createElement("textarea");ta.value=t;document.body.appendChild(ta);ta.select();let ok=false;try{ok=document.execCommand("copy")}catch(_){}ta.remove();return ok}}
function fmtSize(n){if(n<1024)return n+" B";if(n<1048576)return (n/1024).toFixed(2)+" KB";if(n<1073741824)return (n/1048576).toFixed(2)+" MB";return (n/1073741824).toFixed(2)+" GB"}
function showApp(){$("loginCard").hidden=true;$("app").hidden=false;$("who").style.display="flex";$("whoName").textContent=cred.user;list()}
function showLogin(msg){$("loginCard").hidden=false;$("app").hidden=true;$("who").style.display="none";if(msg)$("loginErr").textContent=msg}
async function tryLogin(u,p){
 const r=await fetch("/whoami",{headers:{"x-user":u,"x-auth":p}});
 if(!r.ok)throw new Error("账号或密码错误");
 cred={user:u,pw:p};localStorage.setItem("tg-cred",JSON.stringify(cred));showApp();
}
$("loginBtn").onclick=async()=>{
 const u=$("user").value.trim(),p=$("pw").value;
 if(!u||!p){$("loginErr").textContent="请输入账号和密码";return}
 $("loginBtn").disabled=true;$("loginBtn").textContent="登录中…";$("loginErr").textContent="";
 try{await tryLogin(u,p)}catch(e){$("loginErr").textContent=e.message}
 $("loginBtn").disabled=false;$("loginBtn").textContent="登 录";
};
$("pw").addEventListener("keydown",e=>{if(e.key==="Enter")$("loginBtn").click()});
$("user").addEventListener("keydown",e=>{if(e.key==="Enter")$("pw").focus()});
$("logoutBtn").onclick=()=>{cred=null;localStorage.removeItem("tg-cred");$("pw").value="";showLogin("已退出登录")};
const drop=$("drop"),file=$("file");
drop.onclick=()=>file.click();
drop.ondragover=e=>{e.preventDefault();drop.classList.add("over")};
drop.ondragleave=()=>drop.classList.remove("over");
drop.ondrop=e=>{e.preventDefault();drop.classList.remove("over");upload(e.dataTransfer.files)};
file.onchange=()=>{upload(file.files);file.value=""};
const CHUNK_MAX=19*1024*1024;
function chunkSizeFor(size){
 if(size<=CHUNK_MAX)return Math.max(1,size);
 const target=Math.ceil(size/18);
 return Math.min(CHUNK_MAX,Math.max(4*1024*1024,Math.ceil(target/(1024*1024))*1024*1024));
}
function fmtSpeed(bps){
 if(!bps||bps<=0)return "—";
 if(bps>=1048576)return (bps/1048576).toFixed(2)+" MB/s";
 if(bps>=1024)return (bps/1024).toFixed(0)+" KB/s";
 return Math.round(bps)+" B/s";
}
function fmtETA(sec){
 if(!isFinite(sec)||sec<0)return "—";
 sec=Math.round(sec);
 if(sec<60)return sec+" 秒";
 if(sec<3600)return Math.floor(sec/60)+" 分 "+(sec%60)+" 秒";
 return Math.floor(sec/3600)+" 小时 "+Math.floor(sec%3600/60)+" 分";
}
function chunkXHR(code,idx,blob,onProg,state){
 return new Promise((resolve,reject)=>{
  const xhr=new XMLHttpRequest();
  state.xhrs.add(xhr);
  xhr.open("POST","/up/chunk?code="+encodeURIComponent(code)+"&idx="+idx);
  xhr.setRequestHeader("x-user",cred.user);xhr.setRequestHeader("x-auth",cred.pw);
  xhr.upload.onprogress=e=>{if(e.lengthComputable)onProg(e.loaded)};
  const done=fn=>v=>{state.xhrs.delete(xhr);fn(v)};
  xhr.onload=()=>{let d=null;try{d=JSON.parse(xhr.responseText)}catch(e){}
   if(xhr.status>=200&&xhr.status<300)done(resolve)(d);else done(reject)(new Error((d&&d.error)||("上传失败 "+xhr.status)))};
  xhr.onerror=()=>done(reject)(new Error(state.cancelled?"已取消":"网络错误"));
  xhr.onabort=()=>done(reject)(new Error("已取消"));
  xhr.send(blob);
 });
}
async function uploadOne(f,box,state){
 const st=box.querySelector(".st"),bar=box.querySelector(".bar i");
 const cs=chunkSizeFor(f.size);
 const n=Math.max(1,Math.ceil(f.size/cs));
 const cr=await fetch("/up/create",{method:"POST",headers:Object.assign({"content-type":"application/json"},H()),
  body:JSON.stringify({name:f.name,size:f.size,chunks:n,exp:+$("exp").value,once:+$("once").value,pw:$("dlpw").value,folder_id:(upFolderId&&folders.some(x=>x.id===upFolderId)?upFolderId:0)})});
 const cd=await cr.json().catch(()=>({}));
 if(!cr.ok)throw new Error(cd.error||("创建失败 "+cr.status));
 const codev=cd.code;state.code=codev;
 if(state.cancelled)throw new Error("已取消");
 const loaded=new Array(n).fill(0);
 const t0=Date.now();let lastT=t0,lastDone=0,speed=0;
 const upd=()=>{
  const done=loaded.reduce((a,b)=>a+b,0);
  const now=Date.now(),dt=(now-lastT)/1000;
  if(dt>=0.4){const inst=(done-lastDone)/dt;speed=speed?speed*0.6+inst*0.4:inst;lastT=now;lastDone=done;}
  const pct=f.size?Math.min(100,Math.round(done/f.size*100)):100;
  bar.style.width=pct+"%";
  const eta=speed>0?(f.size-done)/speed:Infinity;
  st.textContent="上传中 "+pct+"% · "+fmtSize(done)+" / "+fmtSize(f.size)+" · "+fmtSpeed(speed)+" · 剩余 "+fmtETA(eta);
 };
 upd();
 const timer=setInterval(upd,500);
 let next=0;
 async function worker(){
  while(next<n){
   if(state.cancelled)throw new Error("已取消");
   const i=next++;const blob=f.slice(i*cs,Math.min(f.size,(i+1)*cs));
   let attempt=0;
   while(true){
    try{await chunkXHR(codev,i,blob,v=>{loaded[i]=v;upd()},state);break;}
    catch(e){
     if(state.cancelled)throw new Error("已取消");
     attempt++;loaded[i]=0;upd();
     if(attempt>=3)throw e;
     await new Promise(r=>setTimeout(r,800*attempt));
    }
   }
   loaded[i]=blob.size;upd();
  }
 }
 try{
  await Promise.all([worker(),worker(),worker(),worker(),worker(),worker()]);
  if(state.cancelled)throw new Error("已取消");
  const fr=await fetch("/up/complete",{method:"POST",headers:Object.assign({"content-type":"application/json"},H()),body:JSON.stringify({code:codev})});
  const fd=await fr.json().catch(()=>({}));
  if(!fr.ok)throw new Error(fd.error||("完成失败 "+fr.status));
 }catch(e){
  clearInterval(timer);
  await fetch("/up/abort",{method:"POST",headers:Object.assign({"content-type":"application/json"},H()),body:JSON.stringify({code:codev})}).catch(()=>{});
  throw e;
 }
 clearInterval(timer);
 bar.style.width="100%";
 const secs=Math.max(0.1,(Date.now()-t0)/1000);
 const link=location.origin+"/"+codev;
 st.innerHTML='上传完成 · 平均 '+fmtSpeed(f.size/secs)+' · <a href="/'+codev+'" target="_blank">'+esc(link)+'</a> <button class="btn alt sm" data-copy="'+esc(link)+'">复制链接</button>';
 const btn=st.querySelector("[data-copy]");
 if(btn)btn.onclick=async()=>{toast(await copyText(link)?"链接已复制":"复制失败，请手动复制")};
}
async function upload(files){
 if(!cred)return;
 const destId=(upFolderId&&folders.some(x=>x.id===upFolderId)?upFolderId:0);
 const destName=folderName(destId);
 const state={cancelled:false,xhrs:new Set(),code:null};
 let ok=0;
 for(const f of files){
  if(state.cancelled)break;
  const box=document.createElement("div");box.className="up";
  box.innerHTML='<div class="nm">'+esc(f.name)+'</div><div class="st">准备上传…</div><div class="bar"><i></i></div><div style="margin-top:10px"><button class="btn danger sm" type="button">取消上传（停止全部）</button></div>';
  $("msg").prepend(box);
  const cancelBtn=box.querySelector("button");
  cancelBtn.onclick=()=>{
   state.cancelled=true;cancelBtn.disabled=true;cancelBtn.textContent="正在取消…";
   for(const x of state.xhrs){try{x.abort()}catch(e){}}
  };
  try{await uploadOne(f,box,state);ok++;cancelBtn.remove();}
  catch(e){
   cancelBtn.remove();
   if(state.cancelled||e.message==="已取消"){
    box.querySelector(".st").textContent="已取消上传，已清理临时分块";
    toast("已取消上传");
    break;
   }
   box.querySelector(".st").textContent="失败："+e.message;box.querySelector(".st").style.color="#b91c1c";
  }
 }
 if(ok){
  toast("已上传到「"+destName+"」");
  const inView=curFolder==="all"||(curFolder==="root"&&destId===0)||curFolder===destId;
  if(!inView){curFolder=destId||"root";upOverride=false}
 }
 list();
}
function folderName(id){if(id==="all")return "全部文件";if(id==="root"||id===0)return "未分类";const f=folders.find(x=>x.id===id);return f?f.name:"未分类"}
function renderUpFolder(){
 if(!upOverride)upFolderId=(typeof curFolder==="number"?curFolder:0);
 if(upFolderId&&!folders.some(f=>f.id===upFolderId)){upFolderId=0;upOverride=false}
 $("upFolder").innerHTML='<option value="0">未分类</option>'+folders.map(f=>'<option value="'+f.id+'">'+esc(f.name)+'</option>').join("");
 $("upFolder").value=String(upFolderId);
 $("upTarget").textContent="上传到："+folderName(upFolderId);
}
function renderFolders(){
 const total=allFiles.length,totalSize=allFiles.reduce((a,f)=>a+f.size,0);
 const root=allFiles.filter(f=>!f.folder_id);
 let html='<button class="fitem'+(curFolder==="all"?" on":"")+'" data-folder="all"><span class="ic">🗂</span>全部文件<span class="cnt">'+total+' · '+fmtSize(totalSize)+'</span></button>';
 html+='<button class="fitem'+(curFolder==="root"?" on":"")+'" data-folder="root"><span class="ic">📥</span>未分类<span class="cnt">'+root.length+' · '+fmtSize(root.reduce((a,f)=>a+f.size,0))+'</span></button>';
 for(const f of folders){
  html+='<button class="fitem'+(curFolder===f.id?" on":"")+'" data-folder="'+f.id+'"><span class="ic">📁</span>'+esc(f.name)+'<span class="cnt">'+f.count+' · '+fmtSize(f.size)+'</span></button>';
 }
 $("folderList").innerHTML=html;
 document.querySelectorAll("[data-folder]").forEach(b=>b.onclick=()=>{
  const v=b.dataset.folder;curFolder=(v==="all"||v==="root")?v:+v;upOverride=false;renderFolders();renderFiles();
 });
 const ops=$("folderOps");
 if(typeof curFolder==="number"){
  ops.innerHTML='<button class="btn alt sm" id="renameFolderBtn">重命名</button><button class="btn danger sm" id="delFolderBtn">删除文件夹</button>';
  $("renameFolderBtn").onclick=async()=>{
   const name=prompt("文件夹新名称",folderName(curFolder));if(!name||!name.trim())return;
   const r=await fetch("/folders/rename",{method:"POST",headers:Object.assign({"content-type":"application/json"},H()),body:JSON.stringify({id:curFolder,name:name.trim()})});
   toast(r.ok?"已重命名":"重命名失败");list();
  };
  $("delFolderBtn").onclick=async()=>{
   if(!confirm("删除文件夹「"+folderName(curFolder)+"」？里面的文件会移到未分类，不会删除文件。"))return;
   const r=await fetch("/folders/delete",{method:"POST",headers:Object.assign({"content-type":"application/json"},H()),body:JSON.stringify({id:curFolder})});
   if(r.ok){curFolder="all";upOverride=false;toast("文件夹已删除，文件已移到未分类")}else toast("删除失败");
   list();
  };
 }else ops.innerHTML="";
 $("crumb").innerHTML='我的文件 / <b>'+esc(folderName(curFolder))+'</b>';
 renderUpFolder();
}
function renderFiles(){
 const q=($("search").value||"").trim().toLowerCase();
 let files=allFiles.filter(f=>{
  if(curFolder==="root"&&f.folder_id)return false;
  if(typeof curFolder==="number"&&f.folder_id!==curFolder)return false;
  if(q&&!f.name.toLowerCase().includes(q))return false;
  return true;
 });
 const so=$("sort").value;
 files=files.slice().sort((a,b)=>{
  if(so==="time")return b.created-a.created;
  if(so==="timeAsc")return a.created-b.created;
  if(so==="size")return b.size-a.size;
  if(so==="sizeAsc")return a.size-b.size;
  return a.name.localeCompare(b.name,"zh");
 });
 if(!files.length){$("files").innerHTML='<div class="empty">'+(q?"没有匹配的文件":"此文件夹暂无文件")+'</div>';return}
 const opts=fid=>'<option value="0"'+(!fid?" selected":"")+'>未分类</option>'+folders.map(f=>'<option value="'+f.id+'"'+(fid===f.id?" selected":"")+'>'+esc(f.name)+'</option>').join("");
 $("files").innerHTML=files.map(f=>{
  const link=location.origin+"/"+f.code;
  const ex=f.expires?new Date(f.expires*1000).toLocaleString():"永不过期";
  const tags=(f.once?'<span class="tag">一次性</span>':"")+(f.hasPw?'<span class="tag">有密码</span>':"");
  const ftag='<span class="tag">📁 '+esc(folderName(f.folder_id||0))+'</span>';
  return '<div class="frow"><div class="nm"><a href="/'+f.code+'" target="_blank">'+esc(f.name)+'</a>'+tags+'</div>'
   +'<div class="meta">'+fmtSize(f.size)+' · '+new Date(f.created*1000).toLocaleString()+' · 过期：'+esc(ex)+' '+ftag+'<br>'+esc(link)+'</div>'
   +'<div class="acts"><button class="btn alt sm" data-share="'+f.code+'">分享</button><a class="btn alt sm" href="/'+f.code+'" target="_blank" style="text-decoration:none;text-align:center">下载</a><button class="btn danger sm" data-del="'+f.code+'" data-name="'+esc(f.name)+'">删除</button><select class="moveSel" data-move="'+f.code+'" title="移动到文件夹">'+opts(f.folder_id||0)+'</select></div></div>';
 }).join("");
 document.querySelectorAll("[data-share]").forEach(b=>b.onclick=async()=>{
  const link=location.origin+"/"+b.dataset.share;
  toast(await copyText(link)?"链接已复制":"复制失败："+link);
 });
 document.querySelectorAll("[data-del]").forEach(b=>b.onclick=async()=>{
  if(!confirm("确定删除「"+b.dataset.name+"」吗？"))return;
  const r=await fetch("/delete",{method:"DELETE",headers:Object.assign({"content-type":"application/json"},H()),body:JSON.stringify({code:b.dataset.del})});
  toast(r.ok?"已删除":"删除失败");list();
 });
 document.querySelectorAll("[data-move]").forEach(sel=>sel.onchange=async()=>{
  const r=await fetch("/move",{method:"POST",headers:Object.assign({"content-type":"application/json"},H()),body:JSON.stringify({code:sel.dataset.move,folder_id:+sel.value})});
  toast(r.ok?"已移动到「"+folderName(+sel.value)+"」":"移动失败");list();
 });
}
async function list(){
 if(!cred)return;
 try{
  const [r,fr]=await Promise.all([fetch("/list",{headers:H()}),fetch("/folders",{headers:H()})]);
  if(!r.ok)throw new Error("加载失败");
  const d=await r.json();
  allFiles=d.files||[];
  folders=fr.ok?((await fr.json()).folders||[]):[];
  if(typeof curFolder==="number"&&!folders.some(f=>f.id===curFolder))curFolder="all";
  $("usageText").textContent=fmtSize(allFiles.reduce((a,f)=>a+f.size,0))+" · "+allFiles.length+" 个文件 · "+folders.length+" 个文件夹";
  renderFolders();renderFiles();
 }catch(e){$("files").innerHTML='<div class="empty">'+esc(e.message)+'</div>'}
}
$("upFolder").addEventListener("change",()=>{upFolderId=+$("upFolder").value;upOverride=true;$("upTarget").textContent="上传到："+folderName(upFolderId)});
$("search").addEventListener("input",renderFiles);
$("sort").addEventListener("change",renderFiles);
$("newFolderBtn").onclick=async()=>{
 const name=prompt("新建文件夹名称");if(!name||!name.trim())return;
 const r=await fetch("/folders",{method:"POST",headers:Object.assign({"content-type":"application/json"},H()),body:JSON.stringify({name:name.trim()})});
 const d=await r.json().catch(()=>({}));
 if(r.ok){toast("文件夹已创建");curFolder=d.id;upOverride=false;list()}else toast(d.error||"创建失败");
};
$("refreshBtn").onclick=list;
if(cred){tryLogin(cred.user,cred.pw).catch(()=>{cred=null;localStorage.removeItem("tg-cred");showLogin()})}
</script></body></html>`;
function dlPage(row,pw){
 const sizeMB=(row.size/1048576).toFixed(2);
 const pwq=pw?"&pw="+encodeURIComponent(pw):"";
 const fastBtn=row.once
  ? '<div id="st">一次性文件请用普通下载（多线程会提前失效）</div>'
  : '<button id="fast">高速下载（多线程）</button><button class="alt" id="cancelDl" hidden>取消下载</button><progress id="bar" max="100" value="0" hidden></progress>';
 return `<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>tgpan</title><style>body{font-family:system-ui;background:#0f1115;color:#e6e6e6;margin:0}.wrap{max-width:520px;margin:60px auto;padding:0 16px}.card{background:#1a1d24;border-radius:14px;padding:24px}button{width:100%;padding:14px;font-size:16px;border-radius:10px;border:none;background:#2b6cb0;color:#fff;cursor:pointer;margin-top:12px}button.alt{background:#2d3748}progress{width:100%;height:20px;margin-top:16px}#st{color:#aaa;margin-top:10px;word-break:break-all;line-height:1.6}</style></head><body><div class="wrap"><div class="card"><h3 style="word-break:break-all">${esc(row.name)}</h3><p>${sizeMB} MB</p>${fastBtn}<button class="alt" onclick="location.href=location.pathname+'?raw=1${pwq}'">普通下载</button><div id="st">文件存储于 Telegram，下载可能稍慢；高速下载在浏览器内存中拼装，超大文件（多 GB）请用普通下载或下载工具</div></div></div><script>
var SIZE=${row.size},NAME=${JSON.stringify(row.name)},PW=${JSON.stringify(pwq)};
var fastBtn=document.getElementById("fast");
if(fastBtn){fastBtn.onclick=async function(){
 var bar=document.getElementById("bar"),st=document.getElementById("st"),cancelBtn=document.getElementById("cancelDl");
 fastBtn.disabled=true;bar.hidden=false;cancelBtn.hidden=false;
 var SEG=8*1024*1024,total=Math.max(1,Math.ceil(SIZE/SEG)),parts=new Array(total),next=0,doneBytes=0,cancelled=false;
 var ctrls=new Set();
 cancelBtn.onclick=function(){cancelled=true;ctrls.forEach(function(c){try{c.abort()}catch(e){}});};
 var t0=Date.now(),lastT=t0,lastDone=0,speed=0;
 function upd(){
  var now=Date.now(),dt=(now-lastT)/1000;
  if(dt>=0.4){var inst=(doneBytes-lastDone)/dt;speed=speed?speed*0.6+inst*0.4:inst;lastT=now;lastDone=doneBytes;}
  var pct=SIZE?Math.min(100,Math.round(doneBytes/SIZE*100)):100;
  bar.value=pct;
  var eta=speed>0?Math.round((SIZE-doneBytes)/speed):0;
  st.textContent="下载中 "+pct+"% · "+(doneBytes/1048576).toFixed(2)+" / "+(SIZE/1048576).toFixed(2)+" MB · "+(speed>=1048576?(speed/1048576).toFixed(2)+" MB/s":Math.round(speed/1024)+" KB/s")+" · 剩余 "+eta+" 秒";
 }
 var timer=setInterval(upd,500);upd();
 async function worker(){
  while(next<total){
   if(cancelled)throw new Error("已取消");
   var i=next++,start=i*SEG,end=Math.min(SIZE,start+SEG)-1,attempt=0;
   while(true){
    var ctrl=new AbortController();ctrls.add(ctrl);
    try{
     var r=await fetch(location.pathname+"?raw=1"+PW,{headers:{range:"bytes="+start+"-"+end},signal:ctrl.signal});
     if(!r.ok&&r.status!==206)throw new Error("下载失败 "+r.status);
     var buf=await r.arrayBuffer();
     if(buf.byteLength!==end-start+1)throw new Error("分段大小不对");
     parts[i]=buf;doneBytes+=buf.byteLength;upd();
     ctrls.delete(ctrl);break;
    }catch(e){
     ctrls.delete(ctrl);
     if(cancelled)throw new Error("已取消");
     attempt++;if(attempt>=3)throw e;
     await new Promise(function(res){setTimeout(res,800*attempt)});
    }
   }
  }
 }
 try{
  await Promise.all([worker(),worker(),worker(),worker(),worker(),worker()]);
  clearInterval(timer);bar.value=100;
  var blob=new Blob(parts),a=document.createElement("a");
  a.href=URL.createObjectURL(blob);a.download=NAME;document.body.appendChild(a);a.click();a.remove();
  setTimeout(function(){URL.revokeObjectURL(a.href)},60000);
  st.textContent="下载完成 · 平均 "+((SIZE/1048576)/Math.max(0.1,(Date.now()-t0)/1000)).toFixed(2)+" MB/s";
 }catch(e){
  clearInterval(timer);
  st.textContent=cancelled?"已取消下载":"下载失败："+e.message+"，可改用普通下载";
 }
 fastBtn.disabled=false;cancelBtn.hidden=true;
};}
</script></body></html>`;
}
export default{async fetch(req,env,ctx){
 const u=new URL(req.url);
 try{await ensureDB(env);}catch(e){}
 if(u.pathname==="/"&&req.method==="GET")return new Response(page,{headers:{"content-type":"text/html;charset=utf-8","cache-control":"no-store"}});
 if(u.pathname==="/whoami"){
  return auth(req,env)?J({ok:true,user:env.AUTH_USER}):J({error:"unauthorized"},401);
 }
 if(u.pathname.startsWith("/up/")&&req.method==="POST"){
  if(!auth(req,env))return J({error:"unauthorized"},401);
  if(!env.TG_TOKEN)return J({error:"TG_TOKEN not configured"},503);
  if(!env.TG_CHAT_ID)return J({error:"TG_CHAT_ID not configured"},503);
  if(u.pathname==="/up/create"){
   const b=await req.json().catch(()=>({}));
   const name=String(b.name||"file").slice(0,300);
   const size=+b.size||0, n=+b.chunks||0;
   if(size<0||n<1||n>100000)return J({error:"bad size"},400);
   let c=code();
   for(let i=0;i<10;i++){const ex=await env.DB.prepare("SELECT code FROM files WHERE code=?").bind(c).first();if(!ex)break;c=code();}
   const exp=+b.exp||0;
   let fid=+b.folder_id||0;
   if(fid){const fo=await env.DB.prepare("SELECT id FROM folders WHERE id=?").bind(fid).first();if(!fo)fid=0;}
   await env.DB.prepare("INSERT INTO files(code,name,size,created,expires,once,pw,pending,folder_id,chunk_count) VALUES(?,?,?,?,?,?,?,1,?,?)")
    .bind(c,name,size,Math.floor(Date.now()/1000),exp?Math.floor(Date.now()/1000)+exp:0,b.once?1:0,String(b.pw||""),fid,n).run();
   return J({code:c});
  }
  if(u.pathname==="/up/chunk"){
   const c=u.searchParams.get("code")||"", idx=+u.searchParams.get("idx");
   const row=await env.DB.prepare("SELECT * FROM files WHERE code=? AND pending=1").bind(c).first();
   if(!row||!(idx>=0))return J({error:"bad session"},400);
   const blob=await req.blob();
   if(blob.size>20*1024*1024)return J({error:"chunk too large"},413);
   const fd=new FormData();
   fd.append("chat_id",String(env.TG_CHAT_ID));
   fd.append("disable_notification","true");
   fd.append("document",new File([blob],row.name+".part"+idx,{type:"application/octet-stream"}));
   let res;
   try{res=await tg(env,"sendDocument",{method:"POST",body:fd});}
   catch(e){return J({error:String(e.message||e)},502);}
   const doc=res.document||{};
   await env.DB.prepare("INSERT OR REPLACE INTO chunks(code,idx,file_id,message_id,size) VALUES(?,?,?,?,?)")
    .bind(c,idx,doc.file_id,res.message_id,blob.size).run();
   return J({ok:true,idx});
  }
  if(u.pathname==="/up/complete"||u.pathname==="/up/abort"){
   const b=await req.json().catch(()=>({}));
   const row=await env.DB.prepare("SELECT * FROM files WHERE code=?").bind(String(b.code||"")).first();
   if(!row)return J({error:"not found"},404);
   if(u.pathname==="/up/abort"){await deleteFile(env,row);return J({ok:true});}
   const cnt=await env.DB.prepare("SELECT COUNT(*) AS n,COALESCE(SUM(size),0) AS s FROM chunks WHERE code=?").bind(row.code).first();
   const expect=row.chunk_count>0?row.chunk_count:Math.max(1,Math.ceil(row.size/(19*1024*1024)));
   if(cnt.n!==expect||cnt.s!==row.size){await deleteFile(env,row);return J({error:"chunk mismatch"},400);}
   await env.DB.prepare("UPDATE files SET pending=0 WHERE code=?").bind(row.code).run();
   return J({ok:true,code:row.code});
  }
  return J({error:"not found"},404);
 }
 if(u.pathname==="/folders"||u.pathname.startsWith("/folders/")||u.pathname==="/move"){
  if(!auth(req,env))return J({error:"unauthorized"},401);
  if(u.pathname==="/folders"&&req.method==="GET"){
   const rows=await env.DB.prepare("SELECT f.id,f.name,f.created,COUNT(fi.code) AS count,COALESCE(SUM(fi.size),0) AS size FROM folders f LEFT JOIN files fi ON fi.folder_id=f.id AND fi.pending=0 GROUP BY f.id ORDER BY f.name").all();
   return J({folders:rows.results});
  }
  const b=await req.json().catch(()=>({}));
  if(u.pathname==="/folders"&&req.method==="POST"){
   const name=String(b.name||"").trim().slice(0,100);
   if(!name)return J({error:"文件夹名称不能为空"},400);
   const dup=await env.DB.prepare("SELECT id FROM folders WHERE name=?").bind(name).first();
   if(dup)return J({error:"已有同名文件夹"},409);
   const r=await env.DB.prepare("INSERT INTO folders(name,created) VALUES(?,?)").bind(name,Math.floor(Date.now()/1000)).run();
   return J({ok:true,id:r.meta.last_row_id});
  }
  if(u.pathname==="/folders/rename"&&req.method==="POST"){
   const name=String(b.name||"").trim().slice(0,100),id=+b.id||0;
   if(!name||!id)return J({error:"bad request"},400);
   const dup=await env.DB.prepare("SELECT id FROM folders WHERE name=? AND id<>?").bind(name,id).first();
   if(dup)return J({error:"已有同名文件夹"},409);
   await env.DB.prepare("UPDATE folders SET name=? WHERE id=?").bind(name,id).run();
   return J({ok:true});
  }
  if(u.pathname==="/folders/delete"&&req.method==="POST"){
   const id=+b.id||0;if(!id)return J({error:"bad request"},400);
   await env.DB.prepare("UPDATE files SET folder_id=0 WHERE folder_id=?").bind(id).run();
   await env.DB.prepare("DELETE FROM folders WHERE id=?").bind(id).run();
   return J({ok:true});
  }
  if(u.pathname==="/move"&&req.method==="POST"){
   const fid=+b.folder_id||0;
   if(fid){const fo=await env.DB.prepare("SELECT id FROM folders WHERE id=?").bind(fid).first();if(!fo)return J({error:"文件夹不存在"},404);}
   const r=await env.DB.prepare("UPDATE files SET folder_id=? WHERE code=?").bind(fid,String(b.code||"")).run();
   if(!r.meta.changes)return J({error:"not found"},404);
   return J({ok:true});
  }
  return J({error:"not found"},404);
 }
 if(u.pathname==="/list"){
  if(!auth(req,env))return J({error:"unauthorized"},401);
  const now=Math.floor(Date.now()/1000);
  const rows=await env.DB.prepare("SELECT * FROM files WHERE pending=0 ORDER BY created DESC").all();
  const out=[];
  for(const r of rows.results){
   if(r.expires&&r.expires<now){ctx.waitUntil(deleteFile(env,r));continue;}
   out.push({code:r.code,name:r.name,size:r.size,created:r.created,expires:r.expires,once:!!r.once,hasPw:!!r.pw,folder_id:r.folder_id||0});
  }
  return J({files:out});
 }
 if(u.pathname==="/delete"&&req.method==="DELETE"){
  if(!auth(req,env))return J({error:"unauthorized"},401);
  const b=await req.json().catch(()=>({}));
  const row=await env.DB.prepare("SELECT * FROM files WHERE code=?").bind(String(b.code||"")).first();
  if(!row)return J({error:"not found"},404);
  await deleteFile(env,row);
  return J({ok:true});
 }
 if(/^\/[A-Za-z0-9]{4}$/.test(u.pathname)&&req.method==="GET"){
  const c=u.pathname.slice(1);
  const ip=req.headers.get("cf-connecting-ip")||"";
  const row=await env.DB.prepare("SELECT * FROM files WHERE code=? AND pending=0").bind(c).first();
  const now=Math.floor(Date.now()/1000);
  if(!row||(row.expires&&row.expires<now)){
   if(row)ctx.waitUntil(deleteFile(env,row));
   try{
    await env.DB.prepare("DELETE FROM misses WHERE ts<?").bind(now-60).run();
    const m=await env.DB.prepare("SELECT COUNT(*) AS n FROM misses WHERE ip=? AND ts>=?").bind(ip,now-60).first();
    if(m.n>=10)return new Response("too many requests",{status:429});
    await env.DB.prepare("INSERT INTO misses(ip,ts) VALUES(?,?)").bind(ip,now).run();
   }catch(e){}
   return new Response("not found",{status:404,headers:{"cache-control":"no-store"}});
  }
  const pw=u.searchParams.get("pw")||"";
  if(row.pw&&pw!==row.pw){
   if(u.searchParams.get("raw"))return new Response("password required",{status:401});
   const html='<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>tgpan</title><style>body{font-family:system-ui;background:#0f1115;color:#e6e6e6;margin:0}.wrap{max-width:420px;margin:60px auto;padding:0 16px}.card{background:#1a1d24;border-radius:14px;padding:24px}input{width:100%;box-sizing:border-box;padding:12px;font-size:16px;border-radius:10px;border:1px solid #444;background:#111;color:#fff}button{width:100%;padding:14px;font-size:16px;border-radius:10px;border:none;background:#2b6cb0;color:#fff;cursor:pointer;margin-top:12px}</style></head><body><div class="wrap"><div class="card"><h3>该文件需要下载密码</h3><input id="p" type="password" placeholder="下载密码"><button onclick="location.href=location.pathname+\'?pw=\'+encodeURIComponent(document.getElementById(\'p\').value)">确定</button></div></div></body></html>';
   return new Response(html,{status:401,headers:{"content-type":"text/html;charset=utf-8","cache-control":"no-store"}});
  }
  const accept=req.headers.get("accept")||"";
  if(!u.searchParams.get("raw")&&accept.includes("text/html")&&!req.headers.get("range")){
   return new Response(dlPage(row,pw),{headers:{"content-type":"text/html;charset=utf-8","cache-control":"no-store"}});
  }
  if(!env.TG_TOKEN)return J({error:"TG_TOKEN not configured"},503);
  const ch=await env.DB.prepare("SELECT * FROM chunks WHERE code=? ORDER BY idx").bind(c).all();
  const chunks=ch.results;
  let start=0,end=row.size-1,isRange=false;
  const range=req.headers.get("range");
  if(range){
   const m=/bytes=(\d*)-(\d*)/.exec(range);
   if(m){
    isRange=true;
    if(m[1]===""&&m[2]!==""){const suf=+m[2];start=Math.max(0,row.size-suf);}
    else{start=+m[1]||0;end=m[2]===""?row.size-1:Math.min(+m[2],row.size-1);}
    if(start>end||start>=row.size)return new Response("range not satisfiable",{status:416,headers:{"content-range":"bytes */"+row.size}});
   }
  }
  const total=end-start+1;
  let offset=0;const plan=[];
  for(const ck of chunks){
   const cs=offset,ce=offset+ck.size-1;offset+=ck.size;
   if(ce<start||cs>end)continue;
   plan.push({ck,from:Math.max(0,start-cs),to:Math.min(ck.size-1,end-cs)});
  }
  async function openChunk(p){
   const nowS=Math.floor(Date.now()/1000);
   let filePath=(p.ck.file_path&&nowS-(p.ck.file_path_ts||0)<3000)?p.ck.file_path:null;
   for(let attempt=0;attempt<2;attempt++){
    if(!filePath){
     const info=await tg(env,"getFile?file_id="+encodeURIComponent(p.ck.file_id));
     filePath=info.file_path;
     ctx.waitUntil(env.DB.prepare("UPDATE chunks SET file_path=?,file_path_ts=? WHERE code=? AND idx=?").bind(filePath,nowS,c,p.ck.idx).run().catch(()=>{}));
    }
    const fr=await fetch("https://api.telegram.org/file/bot"+env.TG_TOKEN+"/"+filePath,{headers:{range:"bytes="+p.from+"-"+p.to}});
    if(fr.ok&&fr.body)return{reader:fr.body.getReader(),remaining:p.to-p.from+1};
    if(attempt===0&&filePath){filePath=null;continue;}
    throw new Error("telegram download "+fr.status);
   }
   throw new Error("telegram download failed");
  }
  let pi=0,reader=null,remaining=0,prefetch=null;
  const stream=new ReadableStream({
   async pull(controller){
    try{
     while(true){
      if(reader){
       const {done,value}=await reader.read();
       if(done){reader=null;continue;}
       let v=value;
       if(v.length>remaining)v=v.slice(0,remaining);
       remaining-=v.length;
       controller.enqueue(v);
       if(remaining<=0){try{await reader.cancel();}catch(e){}reader=null;}
       return;
      }
      if(pi>=plan.length){
       controller.close();
       if(row.once&&!isRange&&end===row.size-1)ctx.waitUntil(deleteFile(env,row));
       return;
      }
      const cur=prefetch||openChunk(plan[pi]);
      prefetch=null;pi++;
      if(pi<plan.length)prefetch=openChunk(plan[pi]);
      const opened=await cur;
      reader=opened.reader;remaining=opened.remaining;
     }
    }catch(e){controller.error(e);}
   },
   cancel(){if(reader)reader.cancel().catch(()=>{});}
  });
  const headers={
   "content-type":"application/octet-stream",
   "content-length":String(total),
   "content-disposition":"attachment; filename*=UTF-8''"+encodeURIComponent(row.name),
   "accept-ranges":"bytes",
   "cache-control":"no-store"
  };
  if(isRange)headers["content-range"]="bytes "+start+"-"+end+"/"+row.size;
  return new Response(stream,{status:isRange?206:200,headers});
 }
 return new Response("not found",{status:404,headers:{"cache-control":"no-store"}});
}};
