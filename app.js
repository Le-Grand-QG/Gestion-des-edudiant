/* USAT – Gestion des étudiants · app.js
   Données (sauvegarde temporaire) : localStorage du navigateur.
   Automatisations : sauvegarde auto + 3 copies de secours, matricule auto, nom en majuscules,
   calcul des soldes/statuts, reçus numérotés, journal auto, 2FA auto-validée, verrouillage,
   déconnexion après 10 min d'inactivité, droits par rôle. */
(function () {
"use strict";
var KEY="usat_db_v1",BK="usat_backups_v1",SES="usat_session_v1",LOCK="usat_lock_v1",FLASH="usat_flash_v1";
var FRAIS=650000,IDLE_MS=10*60*1000,OTP_SEC=60,MAX_FAILS=3,LOCK_SEC=60,DEFAULT_PW="usat2026",YEAR="2026-2027";
var UFR=["UFR Sciences Agronomiques","UFR Technologies & Génie","UFR Biotechnologies","UFR Économie Rurale","UFR Environnement & Eaux"];
var NIV=["Licence 1","Licence 2","Licence 3"],ROLES=["Administrateur","Agent de scolarité","Comptable"];
var PAGE=document.body.getAttribute("data-page"),Q=new URLSearchParams(location.search),db=null,S=null;
var INPUT="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 text-body-md text-light-on-surface focus:border-light-primary focus:outline-none";
var BTN1="px-5 py-2.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-lg hover:opacity-90";
var BTN2="px-5 py-2.5 rounded border border-light-outline-variant text-light-primary font-label text-label-lg hover:bg-light-surface-container-low";

/* ---------- Utilitaires ---------- */
function $(s,r){return (r||document).querySelector(s)}
function $$(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function fm(n){return Math.round(n).toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g," ")+" FCFA"}
function norm(s){return String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()}
function pad(n,l){return String(n).padStart(l,"0")}
function today(){return new Date().toLocaleDateString("sv-SE")}
function fdate(i){if(!i)return"—";var p=i.slice(0,10).split("-");return p[2]+"/"+p[1]+"/"+p[0]}
function hm(d){return d.toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"})}
function fdt(t){var d=new Date(t);return fdate(d.toLocaleDateString("sv-SE"))+" · "+hm(d)}
function fdtAt(t){var d=new Date(t);return fdate(d.toLocaleDateString("sv-SE"))+" à "+hm(d)}
function pct(a,b){return b?(a*100/b).toFixed(1).replace(".",","):"0,0"}
function go(u){location.href=u}
function textOf(e){return(e.textContent||"").replace(/\s+/g," ").trim()}
function setText(e,t){if(e)e.textContent=t}
function findText(sel,t,r){return $$(sel,r).filter(function(e){return textOf(e)===t})[0]}
function btnByText(re,r){return $$("button",r).filter(function(b){return re.test(textOf(b))})[0]}
function digits(s){return String(s||"").replace(/[\s.\-]/g,"")}
function cap(s){return s.toLowerCase().replace(/(^|[\s'’-])([a-zà-ÿ])/g,function(m,a,b){return a+b.toUpperCase()})}
function initialsOf(n){return n.split(/\s+/).slice(0,2).map(function(w){return w[0]}).join("").toUpperCase()}
function sec(id){var h=$("#"+id);return h?h.closest("section"):null}
function dd(section,label,val){if(!section)return;var d=$$("dl > div",section).filter(function(x){return textOf($("dt",x)).replace(/[’']/g,"'")===label})[0];if(d)setText($("dd",d),val||"—")}
function noW(el){if(!el)return;el.className=el.className.replace(/w-\[[^\]]+\]/g,"")}
function neutral(i,bad){if(!i)return;if(bad){i.classList.add("border-light-error");i.classList.remove("border-light-outline-variant");i.setAttribute("aria-invalid","true")}else{i.classList.remove("border-light-error");i.classList.add("border-light-outline-variant");i.removeAttribute("aria-invalid")}}
function banner(el,msg){if(!el)return;if(!msg){el.classList.add("hidden");return}var sp=$$("span",el);setText(sp[sp.length-1],msg);el.classList.remove("hidden")}
function toast(msg,type){var t=document.createElement("div");t.className="fixed bottom-6 right-6 z-[60] max-w-sm rounded px-4 py-3 text-body-md shadow-lg text-white "+(type==="err"?"bg-light-error":"bg-light-primary");t.textContent=msg;document.body.appendChild(t);setTimeout(function(){t.remove()},type==="long"?9000:3500)}
function flash(m){try{sessionStorage.setItem(FLASH,m)}catch(e){}}
function field(l,inner){return'<label class="flex flex-col gap-1.5"><span class="font-label text-label-md text-light-on-surface">'+l+"</span>"+inner+"</label>"}
function modal(title,body,ok,onOk){var o=document.createElement("div");o.className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4";o.innerHTML='<form class="w-full max-w-md rounded bg-light-surface-container-lowest p-6 flex flex-col gap-4 shadow-xl"><h2 class="font-title text-title-md text-light-primary">'+title+"</h2>"+body+'<div class="app-merr text-body-sm text-light-error min-h-[1rem]"></div><div class="flex justify-end gap-3"><button type="button" class="m-cancel '+BTN2+'">Annuler</button><button type="submit" class="'+BTN1+'">'+ok+"</button></div></form>";document.body.appendChild(o);$(".m-cancel",o).onclick=function(){o.remove()};$("form",o).addEventListener("submit",function(e){e.preventDefault();var er=onOk(e.target);if(er)$(".app-merr",o).textContent=er;else o.remove()});var f=$("input,select",o);if(f)f.focus()}

/* ---------- Données (sauvegarde temporaire) ---------- */
async function sha(s){try{var b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));return Array.from(new Uint8Array(b)).map(function(x){return x.toString(16).padStart(2,"0")}).join("")}catch(e){var h=5381;for(var i=0;i<s.length;i++)h=((h<<5)+h+s.charCodeAt(i))|0;return"d"+(h>>>0).toString(16)}}
function hashPw(email,pw){return sha("usat|"+email+"|"+pw)}
function load(){try{var d=JSON.parse(localStorage.getItem(KEY));if(d&&d.students&&d.users&&d.journal)return d}catch(e){}return null}
function snapshot(){try{var c=JSON.parse(JSON.stringify(db));c.students.forEach(function(s){s.photo=""});var b=JSON.parse(localStorage.getItem(BK)||"[]");b.unshift({t:new Date().toISOString(),db:c});b.length=Math.min(b.length,3);localStorage.setItem(BK,JSON.stringify(b))}catch(e){}}
function save(){try{localStorage.setItem(KEY,JSON.stringify(db));snapshot();return true}catch(e){toast("Sauvegarde impossible : stockage plein (photo trop lourde ?).","err");return false}}
async function seed(){
 var rc=0;function R(){rc++;return"REC-2026-"+pad(rc,5)}
 function St(i,nom,pre,sx,tel,pays){return{mat:"USAT26"+pad(i,6),nom:nom,prenom:pre,dn:"2006-"+pad(1+i%9,2)+"-1"+(i%9),sexe:sx,ufr:UFR[1],niv:NIV[0],an:YEAR,tel:tel,ville:"Abidjan",p_nom:"",p_lien:"",p_tel:"",p_prof:"",statut:"actif",ins:"2026-12-0"+(1+i%4),frais:FRAIS,photo:"",pay:pays.map(function(p){return{id:R(),mt:p[0],mode:p[1],d:p[2],by:"Salimata Bamba"}})}}
 var V="Virement bancaire",M="Mobile Money",E="Espèces";
 var st=[St(1,"BARO","Aboubacar","M","0566443648",[[650000,V,"2026-12-02"]]),St(2,"MEH","N’Guessan Koffi Herman","M","0544367299",[[250000,V,"2026-12-01"],[200000,M,"2026-12-03"]]),St(3,"BAKOUAN","Arahinata","F","0100159566",[[650000,E,"2026-12-02"]]),St(4,"KOUAKOU","Koffi Christian Romaric","M","0798640985",[[300000,M,"2026-12-03"]]),St(5,"FOFANA","Fant","M","0711424415",[[650000,V,"2026-12-01"]]),St(6,"PARE","Lacina","M","0768527661",[]),St(7,"MOULO OKOU","Ange Aimé Yassine","M","0100881346",[[400000,M,"2026-12-02"]]),St(8,"LOGNON","Grace Aurélia","F","0797356217",[[650000,E,"2026-12-04"]]),St(9,"AGOUDA","Klolai Ebeniecarmel","F","0140189855",[[150000,M,"2026-12-04"]]),St(10,"SEOUAN","Gnomblesson Emmanuel-Yowan","M","0595972836",[])];
 var raw=[["a.diallo@usat.edu","Aminata Diallo","Administrateur","Directrice de Scolarité","actif","2026-12-04T15:40:00"],["k.mensah@usat.edu","Koffi Mensah","Agent de scolarité","Agent de scolarité","actif","2026-12-04T11:18:00"],["s.bamba@usat.edu","Salimata Bamba","Comptable","Comptable","actif","2026-12-03T17:05:00"],["c.toure@usat.edu","Cheikh Touré","Agent de scolarité","Agent de scolarité","suspendu","2026-11-18T09:42:00"]];
 var users=[];for(var i=0;i<raw.length;i++){var r=raw[i];users.push({email:r[0],name:r[1],role:r[2],title:r[3],statut:r[4],last:new Date(r[5]).toISOString(),pw:await hashPw(r[0],DEFAULT_PW)})}
 return{students:st,users:users,journal:[],seq:11,rseq:rc+1};
}
function log(a,st,detail,who){db.journal.unshift({t:new Date().toISOString(),u:who||(S&&S.name)||"Système",a:a,m:st?st.mat:"",n:st?fullName(st):"",d:detail||""});if(db.journal.length>500)db.journal.length=500;save()}
function nextMat(){var n=db.seq;while(find("USAT26"+pad(n,6)))n++;return"USAT26"+pad(n,6)}
function nextRec(){return"REC-2026-"+pad(db.rseq++,5)}

/* ---------- Étudiants ---------- */
function fullName(s){return s.prenom+" "+s.nom}
function ini(s){return((s.prenom||"?")[0]+(s.nom||"?")[0]).toUpperCase()}
function paid(s){return s.pay.reduce(function(a,p){return a+p.mt},0)}
function solde(s){return Math.max(0,(s.frais||FRAIS)-paid(s))}
function stat(s){return solde(s)===0?"Soldé":"En cours"}
function find(m){return db.students.filter(function(s){return s.mat===m})[0]}
function actifs(){return db.students.filter(function(s){return s.statut==="actif"})}
function avatar(img,s){if(!img)return;if(s.photo){img.src=s.photo;img.alt=fullName(s);return}var d=document.createElement("div");d.className=img.className+" flex items-center justify-center bg-light-primary-container text-light-primary font-label font-semibold";d.textContent=ini(s);img.replaceWith(d)}
function mq(s){return"mat="+encodeURIComponent(s.mat?s.mat:s)}

/* ---------- Session, droits, inactivité ---------- */
function ses(){try{return JSON.parse(sessionStorage.getItem(SES))}catch(e){return null}}
function setSes(o){try{sessionStorage.setItem(SES,JSON.stringify(o))}catch(e){}}
function clearSes(){try{sessionStorage.removeItem(SES)}catch(e){}}
function can(a){var r=S?S.role:"";if(a==="admin")return r==="Administrateur";if(a==="write")return r==="Administrateur"||r==="Agent de scolarité";if(a==="pay")return r==="Administrateur"||r==="Comptable";return true}
function guard(){
 if(PAGE==="login")return true;
 if(PAGE==="otp"){if(S&&S.step==="otp")return true;go("index.html");return false}
 if(!S||S.step!=="ok"){go("index.html");return false}
 if((PAGE==="users"||PAGE==="journal")&&!can("admin")){go("dashboard.html");return false}
 if((PAGE==="form"||PAGE==="archive")&&!can("write")){go("etudiants.html");return false}
 return true}
function logout(msg){log("Déconnexion",null,msg||"Manuelle");clearSes();go("index.html"+(msg?"?timeout=1":""))}
var idleT;function arm(){clearTimeout(idleT);idleT=setTimeout(function(){logout("Inactivité (10 min)")},IDLE_MS)}
function chrome(){
 var h=$("header"),a=$("aside");if(h)h.classList.add("print:hidden");if(a)a.classList.add("print:hidden");
 if(h){var ps=$$("p",h);setText(ps[0],S.name);setText(ps[1],S.title||S.role);var av=$$("span",h).filter(function(x){return/^[A-Z]{2}$/.test(textOf(x))})[0];setText(av,initialsOf(S.name))}
 var nav=$("aside nav");if(!nav)return;
 if(!can("admin"))$$('a[href="utilisateurs.html"],a[href="journal.html"]',nav).forEach(function(x){x.remove()});
 var t=$$("a",nav).filter(function(x){return!x.hasAttribute("aria-current")})[0];
 if(t){var l=t.cloneNode(true),sp=$$("span",l);l.href="#";sp[0].textContent="logout";setText(sp[sp.length-1],"Déconnexion");l.addEventListener("click",function(e){e.preventDefault();logout()});nav.appendChild(l)}
 ["mousemove","keydown","click","scroll"].forEach(function(ev){document.addEventListener(ev,arm,{passive:true})});arm()}

/* ---------- Connexion ---------- */
function lockInfo(){try{return JSON.parse(localStorage.getItem(LOCK))||{fails:0,until:0}}catch(e){return{fails:0,until:0}}}
function setLock(o){try{localStorage.setItem(LOCK,JSON.stringify(o))}catch(e){}}
function pLogin(){
 var f=$("#usat-login-form"),u=$("#username-input"),p=$("#password-input"),er=$("#login-error-message");
 u.value="";p.value="";neutral(u,false);neutral(p,false);banner(er,"");
 if(Q.get("timeout"))banner(er,"Session fermée après 10 minutes d’inactivité. Reconnectez-vous.");
 if(Q.get("blocked"))banner(er,"Trop de codes erronés. Reconnectez-vous.");
 var hint=document.createElement("p");hint.className="font-body text-body-sm text-light-on-surface-variant text-center";hint.innerHTML="Démo : <b>a.diallo@usat.edu</b> / <b>usat2026</b>";f.appendChild(hint);
 f.addEventListener("submit",async function(e){
  e.preventDefault();banner(er,"");neutral(u,false);neutral(p,false);
  var lk=lockInfo(),now=Date.now();
  if(lk.until>now){banner(er,"Compte verrouillé. Réessayez dans "+Math.ceil((lk.until-now)/1000)+" s.");return}
  var id=u.value.trim().toLowerCase();
  if(!id||!p.value){banner(er,"Saisissez votre identifiant et votre mot de passe.");neutral(u,!id);neutral(p,!p.value);return}
  var us=db.users.filter(function(x){return x.email===id||x.email.split("@")[0]===id})[0];
  var ok=us&&us.pw===await hashPw(us.email,p.value);
  if(!ok){lk.fails++;var msg="Identifiant ou mot de passe incorrect";if(lk.fails>=MAX_FAILS){lk.until=now+LOCK_SEC*1000;lk.fails=0;msg="3 échecs : compte verrouillé pendant "+LOCK_SEC+" s."}setLock(lk);log("Échec de connexion",null,"Identifiant : "+id,us?us.name:id);banner(er,msg);neutral(u,true);neutral(p,true);return}
  if(us.statut==="suspendu"){log("Échec de connexion",null,"Compte suspendu",us.name);banner(er,"Ce compte est suspendu. Contactez l’administrateur.");return}
  setLock({fails:0,until:0});
  setSes({step:"otp",email:us.email,name:us.name,role:us.role,title:us.title,otp:String(Math.floor(100000+Math.random()*900000)),exp:now+OTP_SEC*1000,fails:0});
  go("verification.html")})}

/* ---------- Vérification 2FA ---------- */
function pOtp(){
 var f=$("#usat-2fa-form"),ds=$$(".otp-digit"),er=$("#otp-error-message"),cd=$("#countdown-timer"),rs=$("#resend-code-btn");
 setText($("p span",$("#verification-heading").parentElement),S.email);
 ds.forEach(function(d){d.value="";neutral(d,false)});banner(er,"");
 var demo=document.createElement("div");demo.className="rounded bg-light-primary-container text-light-on-primary-container px-3 py-2 text-body-sm";f.insertBefore(demo,f.firstChild);
 function showCode(){demo.innerHTML="Mode démo (pas de SMS) : votre code est <b class=\"font-mono\">"+S.otp+"</b>";console.info("USAT – code 2FA :",S.otp)}
 function code(){return ds.map(function(d){return d.value}).join("")}
 function tick(){var r=Math.max(0,Math.ceil((S.exp-Date.now())/1000));cd.textContent="00:"+pad(r,2);if(r===0)banner(er,"Code expiré. Cliquez sur « Renvoyer le code ».")}
 showCode();tick();setInterval(tick,500);ds[0].focus();
 function submit(){if(f.requestSubmit)f.requestSubmit();else f.dispatchEvent(new Event("submit",{cancelable:true}))}
 ds.forEach(function(d,i){
  d.addEventListener("input",function(){var v=d.value.replace(/\D/g,"");d.value=v.slice(-1);neutral(d,false);if(v&&i<5)ds[i+1].focus();if(code().length===6)submit()});
  d.addEventListener("keydown",function(e){if(e.key==="Backspace"&&!d.value&&i>0){ds[i-1].focus();ds[i-1].value=""}});
  d.addEventListener("paste",function(e){var t=(e.clipboardData||window.clipboardData).getData("text").replace(/\D/g,"").slice(0,6);if(!t)return;e.preventDefault();t.split("").forEach(function(c,k){ds[k].value=c});ds[Math.min(t.length,5)].focus();if(t.length===6)submit()})});
 rs.addEventListener("click",function(){S.otp=String(Math.floor(100000+Math.random()*900000));S.exp=Date.now()+OTP_SEC*1000;setSes(S);showCode();ds.forEach(function(d){d.value="";neutral(d,false)});banner(er,"");ds[0].focus();toast("Nouveau code envoyé.","ok")});
 f.addEventListener("submit",function(e){e.preventDefault();
  if(Date.now()>S.exp){banner(er,"Code expiré. Cliquez sur « Renvoyer le code ».");return}
  if(code()===S.otp){var us=db.users.filter(function(x){return x.email===S.email})[0];if(us)us.last=new Date().toISOString();S.step="ok";setSes(S);log("Connexion",null,"Portail USAT · Réseau interne");go("dashboard.html")}
  else{S.fails=(S.fails||0)+1;ds.forEach(function(d){neutral(d,true);d.value=""});ds[0].focus();banner(er,"Code invalide ou expiré. Veuillez vérifier votre saisie.");if(S.fails>=3){log("Échec 2FA",null,"3 codes erronés");clearSes();go("index.html?blocked=1")}else setSes(S)}});
 var back=$('a[href="index.html"]');if(back)back.addEventListener("click",clearSes)}

/* ---------- Tableau de bord ---------- */
function pDash(){
 var a=actifs(),tot=a.length,att=a.reduce(function(x,s){return x+(s.frais||FRAIS)},0),enc=a.reduce(function(x,s){return x+paid(s)},0);
 var m=a.filter(function(s){return s.sexe==="M"}).length,f=tot-m,nd=a.filter(function(s){return solde(s)>0}).length;
 var secs=$$("main > section"),cards=$$("article",secs[0]);
 function card(i,v,sub){var ps=$$("p",cards[i]);setText(ps[0],v);setText(ps[1],sub)}
 card(0,tot.toLocaleString("fr-FR"),"Année académique "+YEAR);
 card(1,fm(enc),pct(enc,att)+" % du budget annuel recouvré");
 card(2,fm(att-enc),pct(att-enc,att)+" % à percevoir ("+nd+" dossier"+(nd>1?"s":"")+")");
 card(3,tot?Math.round(m*100/tot)+" % / "+Math.round(f*100/tot)+" %":"0 % / 0 %",m+" garçons · "+f+" filles");
 setText($$("span").filter(function(x){return/^Dernière mise à jour/.test(textOf(x))})[0],"Dernière mise à jour : "+fdtAt(new Date().toISOString()));
 var ch=$('[role="img"]',secs[1]),rows=Array.prototype.slice.call(ch.children),cnt=UFR.map(function(u){return a.filter(function(s){return s.ufr===u}).length}),mx=Math.max.apply(null,cnt.concat([1]));
 rows.forEach(function(r,i){if(i>=UFR.length)return;var sp=$$("span",r),bar=$$("div",r).pop();setText(sp[0],UFR[i]);setText(sp[1],cnt[i]);noW(bar);bar.style.width=(cnt[i]*100/mx)+"%"});
 var cs=$$("circle",$("svg[viewBox='0 0 100 100']",secs[1])),len=238.76,cum=0;
 NIV.forEach(function(n,i){var c=a.filter(function(s){return s.niv===n}).length,pt=tot?c/tot*len:0;cs[i+1].setAttribute("stroke-dasharray",pt+" "+len);cs[i+1].setAttribute("stroke-dashoffset",-cum);cum+=pt;
  var lab=findText("span",n,secs[1]);if(lab)setText(lab.parentElement.parentElement.lastElementChild,c+" ("+pct(c,tot)+" %)")});
 var et=findText("span","Étudiants",secs[1]);if(et)setText(et.previousElementSibling,tot.toLocaleString("fr-FR"))}

/* ---------- Recherche ---------- */
function pSearch(){
 var inp=$("#student-search-input"),clr=$("#clear-search-btn"),list=$("#results-list"),tpl=$("li",list).cloneNode(true),rp=$("#results-list-panel"),ep=$("#empty-state-panel"),ip=$("#initial-state-panel"),cnt=$("#results-count-label");
 inp.value=Q.get("q")||"";
 function run(){var q=norm(inp.value.trim());clr.classList.toggle("hidden",!q);list.innerHTML="";
  if(q.length<2){rp.classList.add("hidden");ep.classList.add("hidden");ip.classList.remove("hidden");return}
  var r=actifs().filter(function(s){return norm(s.mat+" "+s.nom+" "+s.prenom+" "+s.prenom+" "+s.nom).indexOf(q)>-1});
  ip.classList.add("hidden");
  if(!r.length){rp.classList.add("hidden");ep.classList.remove("hidden");return}
  ep.classList.add("hidden");rp.classList.remove("hidden");setText(cnt,r.length+(r.length>1?" dossiers trouvés":" dossier trouvé"));
  r.slice(0,50).forEach(function(s){var li=tpl.cloneNode(true),a=$("a",li),l=a.children[0],rg=a.children[1],tx=$$("span",l),rr=Array.prototype.slice.call(rg.children);
   a.href="etudiant.html?"+mq(s);setText(tx[0],fullName(s));setText(tx[1],s.mat);setText($("span",rr[0]),s.ufr);setText($("span",rr[1]),s.niv);avatar($("img",l),s);list.appendChild(li)})}
 inp.addEventListener("input",run);clr.addEventListener("click",function(){inp.value="";run();inp.focus()});run();inp.focus()}

/* ---------- Liste des étudiants ---------- */
function pList(){
 var tb=$("tbody"),rows=$$("tr",tb),tS=rows[0].cloneNode(true),tC=rows[1].cloneNode(true),si=$("#list-search-input"),fu=$("#filter-ufr"),fn=$("#filter-niveau"),cl=$("#list-count-label");
 UFR.forEach(function(u){if(!$$("option",fu).some(function(o){return o.value===u})){var o=document.createElement("option");o.value=o.textContent=u;fu.appendChild(o)}});
 var add=btnByText(/Ajouter/);if(add){if(can("write"))add.onclick=function(){go("formulaire.html")};else add.remove()}
 function run(){var q=norm(si.value.trim());
  var r=actifs().filter(function(s){return(!q||norm(s.mat+" "+s.nom+" "+s.prenom+" "+s.prenom+" "+s.nom).indexOf(q)>-1)&&(!fu.value||s.ufr===fu.value)&&(!fn.value||s.niv===fn.value)});
  r.sort(function(a,b){return(b.ins+b.mat).localeCompare(a.ins+a.mat)});tb.innerHTML="";
  setText(cl,r.length+" dossier"+(r.length>1?"s":"")+" affiché"+(r.length>1?"s":""));
  if(!r.length){tb.innerHTML='<tr><td colspan="5" class="px-5 py-8 text-center text-body-md text-light-on-surface-variant">Aucun dossier ne correspond.</td></tr>';return}
  r.forEach(function(s){var tr=(stat(s)==="Soldé"?tS:tC).cloneNode(true),td=Array.prototype.slice.call(tr.children),n=$$("span",td[0]).pop();
   setText(n,fullName(s));avatar($("img",td[0]),s);setText($("span",td[1]),s.mat);setText($("span",td[2]),s.ufr+" · "+s.niv);var b=$$("span",td[3]);setText(b[b.length-1],stat(s));
   $$("button",td[4]).forEach(function(x){var t=textOf(x);
    if(/Voir/.test(t))x.onclick=function(){go("etudiant.html?"+mq(s))};
    else if(/Modifier/.test(t)){if(can("write"))x.onclick=function(){go("formulaire.html?"+mq(s))};else x.remove()}
    else if(/Archiver/.test(t)){if(can("write"))x.onclick=function(){go("archivage.html?"+mq(s))};else x.remove()}});
   tb.appendChild(tr)})}
 [si,fu,fn].forEach(function(x){x.addEventListener("input",run);x.addEventListener("change",run)});run()}

/* ---------- Dossier étudiant ---------- */
var ACT={"Ajout":function(){return"Dossier étudiant créé"},"Modification":function(e){return"Informations modifiées"},"Versement":function(e){return"Versement de "+e.d+" validé"},"Archivage":function(){return"Dossier archivé"}};
function pFiche(){
 var s=find(Q.get("mat"));if(!s){go("etudiants.html");return}
 var top=$("main > section"),sp=$$("span",top);setText($("h1"),fullName(s));setText(sp[0],s.mat);setText(sp[sp.length-1],s.ufr);avatar($("img",top),s);
 var sI=sec("identite-heading"),sT=sec("tuteur-heading"),sS=sec("scolarite-heading"),sV=sec("versements-heading"),sH=sec("historique-heading");
 dd(sI,"Date de naissance",fdate(s.dn));dd(sI,"Sexe",s.sexe==="F"?"Féminin":"Masculin");dd(sI,"Téléphone",s.tel);dd(sI,"Ville",s.ville);
 dd(sT,"Nom complet",s.p_nom);dd(sT,"Lien de parenté",s.p_lien);dd(sT,"Téléphone",s.p_tel);dd(sT,"Profession",s.p_prof);
 var fr=s.frais||FRAIS,pd=paid(s);
 dd(sS,"Niveau",s.niv);dd(sS,"Année académique",s.an);dd(sS,"Date d'inscription",fdate(s.ins));dd(sS,"Frais de scolarité",fm(fr));dd(sS,"Total payé",fm(pd));dd(sS,"Solde restant",fm(solde(s)));
 var hb=$("header > span",sS);if(hb){var hs=$$("span",hb);setText(hs.length?hs[hs.length-1]:hb,s.statut==="actif"?"Inscrit":"Archivé")}
 var lab=findText("span","Progression du recouvrement",sS);if(lab){var row=lab.parentElement,bar=row.nextElementSibling.firstElementChild;setText(row.lastElementChild,pct(pd,fr)+" %");noW(bar);bar.style.width=Math.min(100,pd*100/fr)+"%"}
 var ul=$("ul",sV),tl=$("li",ul).cloneNode(true);ul.innerHTML="";
 s.pay.map(function(p,i){return{p:p,n:i+1}}).reverse().forEach(function(x){var li=tl.cloneNode(true),sp2=$$("div:first-child span",li),rs=$$("div:last-child > span",li);
  setText($$("span",li.children[0])[0],"Tranche "+x.n+" · "+x.p.mode);setText($$("span",li.children[0])[1],fdate(x.p.d)+" · Réf. "+x.p.id.replace("REC","PAY"));
  setText($$("span",li.children[1])[0],fm(x.p.mt));var b=$("button",li);if(b)b.onclick=function(){go("recu.html?"+mq(s)+"&id="+x.p.id)};ul.appendChild(li)});
 if(!s.pay.length)ul.innerHTML='<li class="px-5 py-4 text-body-sm text-light-on-surface-variant">Aucun versement enregistré.</li>';
 var pb=btnByText(/Enregistrer un versement/,sV);if(pb){if(can("pay")&&s.statut==="actif")pb.onclick=function(){payFlow(s)};else pb.remove()}
 var ol=$("ol",sH),tl2=$("li",ol).cloneNode(true);ol.innerHTML="";
 var ev=db.journal.filter(function(e){return e.m===s.mat&&ACT[e.a]}).slice(0,8);
 ev.forEach(function(e){var li=tl2.cloneNode(true),t=$$("div span",li);setText(t[0],ACT[e.a](e));setText(t[1],fdtAt(e.t)+" · Par "+e.u);ol.appendChild(li)});
 if(!ev.length)ol.innerHTML='<li class="text-body-sm text-light-on-surface-variant">Aucun événement enregistré.</li>';
 var f=$("footer");$$("button",f).forEach(function(b){var t=textOf(b);
  if(/Modifier/.test(t)){if(can("write"))b.onclick=function(){go("formulaire.html?"+mq(s))};else b.remove()}
  else if(/Archiver/.test(t)){if(can("write")&&s.statut==="actif")b.onclick=function(){go("archivage.html?"+mq(s))};else b.remove()}});
 var back=$('a[href="recherche.html"]');if(back)back.href="recherche.html"}
function payFlow(s){
 if(solde(s)===0){toast("Ce dossier est déjà soldé.","ok");return}
 modal("Enregistrer un versement",field("Montant (FCFA)",'<input name="mt" type="number" min="1" max="'+solde(s)+'" placeholder="Solde restant : '+fm(solde(s))+'" class="'+INPUT+'">')+field("Mode de paiement",'<select name="mode" class="'+INPUT+'"><option>Espèces</option><option>Mobile Money</option><option>Virement bancaire</option></select>'),"Valider",function(f){
  var mt=parseInt(f.elements.mt.value,10);if(!mt||mt<1)return"Montant invalide.";if(mt>solde(s))return"Le montant dépasse le solde restant ("+fm(solde(s))+").";
  var p={id:nextRec(),mt:mt,mode:f.elements.mode.value,d:today(),by:S.name};s.pay.push(p);log("Versement",s,fm(mt));go("recu.html?"+mq(s)+"&id="+p.id)})}

/* ---------- Formulaire ajout / modification ---------- */
function pForm(){
 var s=Q.get("mat")?find(Q.get("mat")):null,edit=!!s;if(Q.get("mat")&&!s){go("etudiants.html");return}
 var form=$("form"),sE=sec("etudiant-section-heading"),sT=sec("tuteur-section-heading"),sS=sec("scolarite-section-heading"),sP=sec("photo-section-heading");
 function F(sc,l){var x=$$("label",sc).filter(function(z){var q=$("span",z);return q&&textOf(q)===l})[0];return x?$("input,select",x):null}
 var fmat=F(sE,"Matricule"),an=F(sE,"Année académique"),nom=F(sE,"Nom"),pre=F(sE,"Prénom(s)"),dn=F(sE,"Date de naissance"),ufr=F(sE,"UFR"),niv=F(sE,"Niveau"),tel=F(sE,"Téléphone"),ville=F(sE,"Ville"),rad=$$("input[name=gender]",form);
 var tn=F(sT,"Nom complet"),tl=F(sT,"Lien de parenté"),tt=F(sT,"Téléphone"),tp=F(sT,"Profession"),pv=$("input[type=number]",sS),photo="";
 var FL=[fmat,an,nom,pre,dn,ufr,niv,tel,ville,tn,tl,tt,tp];
 $$("input[type=text],input[type=tel],input[type=date],input[type=number]",form).forEach(function(i){i.value=""});FL.forEach(function(i){neutral(i,false)});
 $$("#matricule-error,#phone-error").forEach(function(e){e.classList.add("hidden")});
 setText($("h1"),edit?"Modifier le dossier étudiant":"Ajouter un étudiant");
 function sel(el,v){$$("option",el).forEach(function(o,i){if(textOf(o)===v)el.selectedIndex=i})}
 if(edit){fmat.value=s.mat;fmat.readOnly=true;fmat.classList.add("bg-light-surface-container-low");an.value=s.an;nom.value=s.nom;pre.value=s.prenom;dn.value=s.dn;sel(ufr,s.ufr);sel(niv,s.niv);tel.value=s.tel;ville.value=s.ville;
  rad.forEach(function(r){r.checked=r.value===s.sexe});tn.value=s.p_nom;sel(tl,s.p_lien);tt.value=s.p_tel;tp.value=s.p_prof;sS.classList.add("hidden")}
 else{fmat.value=nextMat();an.value=YEAR;rad[0].checked=true}
 var area=$('[aria-label^="Zone"]',sP);
 function showPh(u){if(!area)return;area.innerHTML='<img src="'+u+'" alt="Photo" class="w-full h-full rounded-full object-cover">';area.classList.add("overflow-hidden")}
 function readImg(f){if(!f)return;if(!/^image\//.test(f.type)){toast("Choisissez un fichier image.","err");return}var r=new FileReader();r.onload=function(){var im=new Image();im.onload=function(){var k=Math.min(1,240/Math.max(im.width,im.height)),cv=document.createElement("canvas");cv.width=Math.round(im.width*k);cv.height=Math.round(im.height*k);cv.getContext("2d").drawImage(im,0,0,cv.width,cv.height);photo=cv.toDataURL("image/jpeg",0.8);showPh(photo)};im.src=r.result};r.readAsDataURL(f)}
 function mkIn(c){var i=document.createElement("input");i.type="file";i.accept="image/*";if(c)i.setAttribute("capture","user");i.className="hidden";document.body.appendChild(i);i.onchange=function(){readImg(i.files[0])};return i}
 var gal=mkIn(false),cam=mkIn(true);
 $$("button",sP).forEach(function(b){var t=textOf(b);if(/Prendre/.test(t))b.onclick=function(){cam.click()};if(/galerie/.test(t))b.onclick=function(){gal.click()}});
 if(area){area.style.cursor="pointer";area.onclick=function(){gal.click()}}
 if(edit&&s.photo)showPh(s.photo);
 var cn=btnByText(/Annuler/,form);if(cn)cn.onclick=function(){go(edit?"etudiant.html?"+mq(s):"etudiants.html")};
 function errAt(i,m){var l=i.closest("label")||i.parentElement,e=$(".app-err",l);if(!e){e=document.createElement("span");e.className="app-err font-body text-body-sm text-light-error";l.appendChild(e)}e.textContent=m;neutral(i,true)}
 form.addEventListener("submit",function(e){e.preventDefault();$$(".app-err").forEach(function(x){x.remove()});FL.forEach(function(i){neutral(i,false)});
  var bad=null;function E(i,m){errAt(i,m);if(!bad)bad=i}
  var m=fmat.value.trim().toUpperCase();
  if(!m)E(fmat,"Matricule obligatoire");else if(!/^[A-Z0-9-]{6,20}$/.test(m))E(fmat,"Matricule invalide (lettres et chiffres)");else if(!edit&&find(m))E(fmat,"Ce matricule existe déjà");
  if(!an.value.trim())E(an,"Année académique obligatoire");if(!nom.value.trim())E(nom,"Nom obligatoire");if(!pre.value.trim())E(pre,"Prénom(s) obligatoire(s)");
  if(!dn.value)E(dn,"Date de naissance obligatoire");else if(dn.value>today()||dn.value<"1930-01-01")E(dn,"Date de naissance incohérente");
  var t1=digits(tel.value),t2=digits(tt.value);if(!/^\d{10}$/.test(t1))E(tel,"Téléphone : 10 chiffres");
  if(t2&&!/^\d{10}$/.test(t2))E(tt,"Téléphone : 10 chiffres");
  if(!edit){if(!tn.value.trim())E(tn,"Nom du parent / tuteur obligatoire");if(!t2)E(tt,"Téléphone du parent / tuteur obligatoire")}
  var mt=pv&&pv.value?parseInt(pv.value,10):0;if(mt&&(mt<1||mt>FRAIS)){toast("Premier versement : entre 1 et "+fm(FRAIS)+".","err");return}
  if(bad){bad.focus();return}
  var o={mat:m,nom:nom.value.trim().toUpperCase(),prenom:cap(pre.value.trim()),dn:dn.value,sexe:rad.filter(function(r){return r.checked})[0].value,ufr:ufr.value,niv:niv.value,an:an.value.trim(),tel:t1,ville:ville.value.trim(),p_nom:tn.value.trim(),p_lien:tl.value,p_tel:t2,p_prof:tp.value.trim()};
  if(photo)o.photo=photo;
  if(edit){Object.assign(s,o);log("Modification",s,"Informations mises à jour");flash("Dossier mis à jour.")}
  else{o.statut="actif";o.ins=today();o.frais=FRAIS;o.pay=[];o.photo=o.photo||"";db.students.push(o);var n=parseInt(m.slice(6),10);if(/^USAT26\d{6}$/.test(m)&&n>=db.seq)db.seq=n+1;log("Ajout",o,"");
   if(mt>0){o.pay.push({id:nextRec(),mt:mt,mode:"Espèces",d:today(),by:S.name});log("Versement",o,fm(mt))}flash("Étudiant enregistré.")}
  save();go("etudiant.html?"+mq(m))})}

/* ---------- Confirmation d'archivage ---------- */
function pArchive(){
 var s=find(Q.get("mat"));if(!s||s.statut!=="actif"){go("etudiants.html");return}
 avatar($("main img"),s);
 [["Moussa Koné",fullName(s)],["USAT26000456",s.mat],["UFR Technologies & Génie",s.ufr]].forEach(function(x){$$("main p, main span").forEach(function(e){if(!e.children.length&&textOf(e)===x[0])e.textContent=x[1]})});
 var pairs=[["Date de naissance",fdate(s.dn)],["Sexe",s.sexe==="F"?"Féminin":"Masculin"],["Téléphone",s.tel],["Ville",s.ville],["Nom complet",s.p_nom],["Lien de parenté",s.p_lien],["Téléphone",s.p_tel],["Profession",s.p_prof]],ps=$$("main p"),c=0;
 pairs.forEach(function(pr){for(;c<ps.length;c++){if(textOf(ps[c])===pr[0]){setText(ps[c].nextElementSibling,pr[1]||"—");c++;break}}});
 function cancel(){go("etudiant.html?"+mq(s))}
 var no=btnByText(/Annuler/),yes=btnByText(/Oui, archiver/);
 if(no)no.onclick=cancel;if(yes)yes.onclick=function(){s.statut="archivé";s.archive=new Date().toISOString();log("Archivage",s,"");flash("Dossier archivé (non effacé).");go("etudiants.html")};
 document.addEventListener("keydown",function(e){if(e.key==="Escape")cancel()});
 var bk=findText("span","Retour à la recherche");if(bk){bk.style.cursor="pointer";bk.onclick=function(){go("recherche.html")}}}

/* ---------- Reçu ---------- */
function pReceipt(){
 var s=find(Q.get("mat"));if(!s){go("etudiants.html");return}
 var idx=s.pay.map(function(p){return p.id}).indexOf(Q.get("id"));if(idx<0)idx=s.pay.length-1;if(idx<0){go("etudiant.html?"+mq(s));return}
 var p=s.pay[idx],after=Math.max(0,(s.frais||FRAIS)-s.pay.slice(0,idx+1).reduce(function(a,x){return a+x.mt},0));
 setText($$("main p").filter(function(x){return/^N°/.test(textOf(x))})[0],"N° "+p.id);
 var blk=$$("article > section")[0],ps=$$("p",blk);setText(ps[0],fullName(s));setText(ps[1],s.mat);setText(ps[2],s.ufr+" · "+s.niv+" ("+s.an.replace("-","–")+")");avatar($("img",blk),s);
 function D(l,v){var d=$$("dl > div").filter(function(x){return textOf($("dt",x))===l})[0];if(!d)return;var sp=$$("dd span",d);setText(sp.length?sp[sp.length-1]:$("dd",d),v)}
 D("Date du paiement",fdate(p.d));D("Mode de paiement",p.mode);D("Montant payé",fm(p.mt));D("Solde restant",fm(after));
 var fe=btnByText(/Fermer/),dl=btnByText(/Télécharger/);if(fe){fe.parentElement.classList.add("print:hidden");fe.onclick=function(){go("etudiant.html?"+mq(s))}}
 if(dl)dl.onclick=function(){window.print()}}

/* ---------- Utilisateurs ---------- */
function pUsers(){
 var tb=$("tbody"),rows=$$("tr",tb),rt={"Administrateur":rows[0].cloneNode(true),"Agent de scolarité":rows[1].cloneNode(true),"Comptable":rows[2].cloneNode(true)},stt={actif:rows[0].cloneNode(true),suspendu:rows[3].cloneNode(true)};
 var cnt=$$("span").filter(function(x){return/comptes? enregistrés?/.test(textOf(x))})[0];
 function render(){tb.innerHTML="";setText(cnt,db.users.length+" compte"+(db.users.length>1?"s":"")+" enregistré"+(db.users.length>1?"s":""));
  db.users.forEach(function(u){var tr=(rt[u.role]||rt["Agent de scolarité"]).cloneNode(true),td=Array.prototype.slice.call(tr.children),st=stt[u.statut==="suspendu"?"suspendu":"actif"],sp=$$("span",td[0]);
   setText(sp[0],initialsOf(u.name));setText(sp[1],u.name);setText(sp[2],u.email);var rb=$$("span",td[1]);setText(rb[rb.length-1],u.role);
   td[2].innerHTML=st.children[2].innerHTML;td[4].innerHTML=st.children[4].innerHTML;setText($("span",td[3]),u.last?fdt(u.last):"Jamais connecté");
   $$("button",td[4]).forEach(function(b){var t=textOf(b);
    if(/Suspendre|Réactiver/.test(t))b.onclick=function(){if(u.email===S.email){toast("Vous ne pouvez pas suspendre votre propre compte.","err");return}u.statut=u.statut==="suspendu"?"actif":"suspendu";log("Modification",null,"Compte "+u.email+(u.statut==="suspendu"?" suspendu":" réactivé"));render()};
    else b.onclick=async function(){u.pw=await hashPw(u.email,DEFAULT_PW);log("Modification",null,"Mot de passe de "+u.email+" réinitialisé");toast("Mot de passe de "+u.name+" réinitialisé : "+DEFAULT_PW+" (à changer).","long")}});
   tb.appendChild(tr)})}
 var add=btnByText(/Ajouter un utilisateur/);
 if(add)add.onclick=function(){modal("Ajouter un utilisateur",field("Nom complet",'<input name="nm" class="'+INPUT+'">')+field("E-mail institutionnel",'<input name="em" type="email" placeholder="p.nom@usat.edu" class="'+INPUT+'">')+field("Rôle",'<select name="rl" class="'+INPUT+'">'+ROLES.map(function(r){return"<option>"+r+"</option>"}).join("")+"</select>"),"Créer le compte",function(f){
  var n=f.elements.nm.value.trim(),em=f.elements.em.value.trim().toLowerCase();if(!n||!em)return"Nom et e-mail obligatoires.";if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em))return"E-mail invalide.";if(db.users.some(function(u){return u.email===em}))return"Cet e-mail existe déjà.";
  hashPw(em,DEFAULT_PW).then(function(h){db.users.push({email:em,name:cap(n),role:f.elements.rl.value,title:f.elements.rl.value,statut:"actif",last:"",pw:h});log("Ajout",null,"Compte "+em+" ("+f.elements.rl.value+") · mot de passe initial : "+DEFAULT_PW);render()})})};
 render()}

/* ---------- Journal + sauvegardes ---------- */
function pJournal(){
 var tb=$("tbody"),rows=$$("tr",tb),tp={};rows.forEach(function(r){tp[textOf(r.children[2])]=r.cloneNode(true)});
 var alias={"Échec de connexion":"Archivage","Échec 2FA":"Archivage","Déconnexion":"Connexion","Sauvegarde":"Modification"};
 var mt=$("td:nth-child(4) span span",tb),mcls=mt?mt.className:"font-mono";
 var us=$("#log-user-filter"),dt=$("#log-date-filter"),cl=$("#log-count-label");
 var names=[];db.users.forEach(function(u){names.push(u.name)});db.journal.forEach(function(e){if(names.indexOf(e.u)<0)names.push(e.u)});
 us.innerHTML='<option value="">Tous les utilisateurs</option>'+names.map(function(n){return'<option value="'+esc(n)+'">'+esc(n)+"</option>"}).join("");
 function run(){var r=db.journal.filter(function(e){return(!us.value||e.u===us.value)&&(!dt.value||new Date(e.t).toLocaleDateString("sv-SE")===dt.value)});tb.innerHTML="";
  setText(cl,r.length+" entrée"+(r.length>1?"s":"")+" affichée"+(r.length>1?"s":""));
  r.slice(0,200).forEach(function(e){var tr=(tp[e.a]||tp[alias[e.a]]||rows[0]).cloneNode(true),td=Array.prototype.slice.call(tr.children);
   tr.setAttribute("data-user",e.u);tr.setAttribute("data-date",new Date(e.t).toLocaleDateString("sv-SE"));
   setText($("span",td[0]),fdt(e.t));setText($("span",td[1]),e.u);var b=$$("span",td[2]);setText(b[b.length-1],e.a);
   var c=$("span",td[3]);if(e.m)c.innerHTML=esc(e.n)+' (<span class="'+mcls+'">'+esc(e.m)+")</span>";else setText(c,e.d||"Portail USAT · Réseau interne");tb.appendChild(tr)});
  if(!r.length)tb.innerHTML='<tr><td colspan="4" class="px-5 py-8 text-center text-body-md text-light-on-surface-variant">Aucune entrée.</td></tr>'}
 us.addEventListener("change",run);dt.addEventListener("change",run);run();
 var bar=document.createElement("div");bar.className="flex flex-wrap gap-3 pt-2";
 bar.innerHTML='<button type="button" id="b-exp" class="'+BTN2+'">Exporter la sauvegarde (JSON)</button><button type="button" id="b-imp" class="'+BTN2+'">Importer une sauvegarde</button><button type="button" id="b-rst" class="'+BTN2+'">Réinitialiser les données de démo</button><input id="f-imp" type="file" accept="application/json" class="hidden">';
 $("main").appendChild(bar);
 $("#b-exp").onclick=function(){var a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(db,null,1)],{type:"application/json"}));a.download="usat-sauvegarde-"+today()+".json";a.click();log("Sauvegarde",null,"Export JSON");run()};
 $("#b-imp").onclick=function(){$("#f-imp").click()};
 $("#f-imp").onchange=function(){var f=this.files[0];if(!f)return;var r=new FileReader();r.onload=function(){try{var d=JSON.parse(r.result);if(!d.students||!d.users||!d.journal)throw 0;db=d;save();log("Sauvegarde",null,"Import JSON");flash("Sauvegarde importée.");location.reload()}catch(e){toast("Fichier de sauvegarde invalide.","err")}};r.readAsText(f)};
 $("#b-rst").onclick=function(){if(confirm("Effacer toutes les données et recharger les données de démo ?")){localStorage.removeItem(KEY);localStorage.removeItem(BK);clearSes();go("index.html")}}}

/* ---------- Démarrage ---------- */
async function init(){
 db=load();if(!db){db=await seed();save()}
 S=ses();if(!guard())return;
 try{var fl=sessionStorage.getItem(FLASH);if(fl){sessionStorage.removeItem(FLASH);toast(fl,"ok")}}catch(e){}
 if(PAGE!=="login"&&PAGE!=="otp")chrome();
 var R={login:pLogin,otp:pOtp,dashboard:pDash,search:pSearch,list:pList,fiche:pFiche,form:pForm,archive:pArchive,receipt:pReceipt,users:pUsers,journal:pJournal};
 try{R[PAGE]()}catch(e){console.error(e);toast("Erreur d’affichage : "+e.message,"err")}}
init();
})();
