(()=>{"use strict";
const $=id=>document.getElementById(id);
let map=null,layer=null,loading=false,lastLoaded=0,lastAttempt=0,lastVehicles=[],selectedGpsVehicle="";
const AUTO_REFRESH_MS=15*60*1000;
const client=window.supabase?.createClient("https://tmojdzjbjdjsltpbbpbn.supabase.co","sb_publishable_38HFD0PHkhVhTvSiYxMY4Q_AIi7ZNos");
function status(s,bad=false){const e=$("gpsMessage");if(e){e.textContent=s;e.className="message"+(bad?" error":"");}}
function safe(v){return String(v??"—").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));}
function gpsPageVisible(){const p=$("page-gps");return !!p&&p.classList.contains("active");}
function initMap(){
 const el=$("gpsMap");if(!el||!gpsPageVisible())return false;
 if(map){map.invalidateSize();return true;}
 if(!window.L){el.innerHTML='<div style="padding:18px;color:#657187">Карта не загрузилась. Проверь подключение к интернету и нажми «Обновить точки».</div>';return false;}
 try{map=L.map(el).setView([55.75,37.61],4);L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(map);layer=L.layerGroup().addTo(map);return true;}
 catch(e){map=null;layer=null;el.innerHTML='<div style="padding:18px;color:#657187">Не удалось открыть карту: '+safe(e.message)+'</div>';return false;}
}
function drawMarkers(){
 if(!gpsPageVisible()||!initMap()||!layer)return;
 layer.clearLayers();const valid=[];
 const visible=selectedGpsVehicle?lastVehicles.filter(v=>(v.vehicleNumber||v.name)===selectedGpsVehicle):lastVehicles;
 for(const v of visible){if(v.available&&Number.isFinite(Number(v.latitude))&&Number.isFinite(Number(v.longitude))){
  valid.push(v);const marker=L.marker([Number(v.latitude),Number(v.longitude)]).addTo(layer);
  marker.bindPopup("<b>"+safe(v.vehicleNumber||v.name)+"</b><br>"+safe(v.time?new Date(v.time).toLocaleString("ru-RU"):"—")+"<br>Скорость: "+safe(v.speed??"—")+" км/ч");
 }}
 if(selectedGpsVehicle&&valid.length){map.setView([Number(valid[0].latitude),Number(valid[0].longitude)],13);}
 else if(valid.length)map.fitBounds(L.latLngBounds(valid.map(v=>[Number(v.latitude),Number(v.longitude)])).pad(.18),{maxZoom:12});
 else map.setView([55.75,37.61],4);
 setTimeout(()=>map&&map.invalidateSize(),100);
}
function renderFleetOverview(vehicles){
 const total=vehicles.length;
 const moving=vehicles.filter(v=>v.available&&v.speed!=null&&Number.isFinite(Number(v.speed))&&Number(v.speed)>3).length;
 const stopped=vehicles.filter(v=>v.available&&v.speed!=null&&Number.isFinite(Number(v.speed))&&Number(v.speed)<=3).length;
 const noSignal=vehicles.filter(v=>!v.available||!Number.isFinite(Number(v.latitude))||!Number.isFinite(Number(v.longitude))).length;
 const withIgnition=vehicles.filter(v=>typeof v.ignitionOn==="boolean"&&v.ignitionOn).length;
 const summary=$("gpsSummary");
 if(summary)summary.innerHTML=[
  ["Всего машин",total,"В автопарке"],
  ["Движутся",moving,"Скорость выше 3 км/ч"],
  ["Стоят",stopped,"По данным скорости"],
  ["Нет GPS-точки",noSignal,"Нет актуальных координат"]
 ].map((x,i)=>'<div class="gps-summary-card"><span>'+x[0]+'</span><b>'+x[1]+'</b><small>'+x[2]+'</small></div>').join("");
 const cards=$("gpsFleetCards");
 if(cards)cards.innerHTML=vehicles.map(v=>{
  const plate=safe(v.vehicleNumber||v.name||"Без номера");
  const valid=!!v.available&&Number.isFinite(Number(v.latitude))&&Number.isFinite(Number(v.longitude));
  const speed=v.speed==null?null:Number(v.speed);
  const movement=!valid?"Нет GPS":!Number.isFinite(speed)?"Нет данных о скорости":speed>3?"Движется":"Стоит";
  const cls=!valid?"offline":movement==="Движется"?"moving":movement==="Стоит"?"stopped":"unknown";
  const ignition=typeof v.ignitionOn==="boolean"?(v.ignitionOn?"Включено":"Выключено"):"Нет данных";
  const time=v.time?new Date(v.time).toLocaleString("ru-RU"):"Нет времени";
  return '<article class="gps-fleet-card"><div class="gps-fleet-card-top"><b>'+plate+'</b><span class="gps-state '+cls+'">'+movement+'</span></div><div class="gps-fleet-metrics"><div><small>Скорость</small><strong>'+(speed==null||!Number.isFinite(speed)?"—":safe(speed)+" км/ч")+'</strong></div><div><small>Зажигание</small><strong>'+ignition+'</strong></div></div><div class="gps-fleet-time">Последний сигнал: '+safe(time)+'</div></article>';
 }).join("");
 const attention=[];
 for(const v of vehicles){
  const plate=safe(v.vehicleNumber||v.name||"Машина");
  const valid=!!v.available&&Number.isFinite(Number(v.latitude))&&Number.isFinite(Number(v.longitude));
  if(!valid){attention.push(plate+": нет актуальной GPS-точки");continue;}
  const stamp=Date.parse(v.time||"");
  if(Number.isFinite(stamp)&&Date.now()-stamp>30*60*1000)attention.push(plate+": сигнал старше 30 минут");
  if(v.speed==null||!Number.isFinite(Number(v.speed)))attention.push(plate+": не получена скорость");
 }
 const list=$("gpsAttention");
 if(list)list.innerHTML=attention.length?attention.map(x=>'<div class="gps-attention-item"><span class="gps-attention-dot"></span>'+x+'</div>').join(""):'<div class="gps-all-good">По последним данным замечаний нет.</div>';
 const updated=$("gpsFleetUpdated");
 if(updated)updated.textContent="Данные: "+new Date().toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"})+" · зажигание включено: "+withIgnition;
}
const GPS_EVENTS_KEY="moyAvtoparkGpsEventsV1";
const GPS_STATE_KEY="moyAvtoparkGpsStateV1";
function readGpsEvents(){try{const x=JSON.parse(localStorage.getItem(GPS_EVENTS_KEY)||"[]");return Array.isArray(x)?x:[];}catch{return [];}}
function renderGpsEvents(){
 const el=$("gpsEventsList");if(!el)return;
 const events=readGpsEvents();
 el.innerHTML=events.length?events.slice(0,40).map(e=>'<div class="recent-item"><div><b>'+safe(e.plate)+' · '+safe(e.title)+'</b><small>'+safe(e.detail)+' · '+safe(new Date(e.at).toLocaleString("ru-RU"))+'</small></div></div>').join(""):'<div class="empty-state">Пока нет изменений. Журнал начнёт заполняться при смене статусов.</div>';
}
function recordGpsEvents(vehicles){
 let previous={};try{previous=JSON.parse(localStorage.getItem(GPS_STATE_KEY)||"{}")||{};}catch{}
 const events=readGpsEvents(), now=new Date().toISOString();
 for(const v of vehicles){
  const plate=String(v.vehicleNumber||v.name||"Без номера");
  const valid=!!v.available&&Number.isFinite(Number(v.latitude))&&Number.isFinite(Number(v.longitude));
  const speed=v.speed==null?null:Number(v.speed);
  const movement=!valid?"Нет GPS":!Number.isFinite(speed)?"Нет данных о скорости":speed>3?"Движется":"Стоит";
  const ignition=typeof v.ignitionOn==="boolean"?v.ignitionOn:null;
  const old=previous[plate];
  if(old){
   if(old.movement!==movement)events.unshift({plate,title:"Изменение движения",detail:old.movement+" → "+movement,at:now});
   if(old.ignition!==ignition&&ignition!==null)events.unshift({plate,title:"Зажигание",detail:ignition?"Включено":"Выключено",at:now});
   if(old.valid!==valid)events.unshift({plate,title:valid?"GPS восстановлен":"Потеря GPS-сигнала",detail:valid?"Координаты снова получены":"Нет актуальных координат",at:now});
  }
  previous[plate]={movement,ignition,valid};
 }
 try{localStorage.setItem(GPS_STATE_KEY,JSON.stringify(previous));localStorage.setItem(GPS_EVENTS_KEY,JSON.stringify(events.slice(0,200)));}catch{}
 renderGpsEvents();
}
const clearEventsButton=$("clearGpsEvents");
if(clearEventsButton)clearEventsButton.addEventListener("click",()=>{localStorage.removeItem(GPS_EVENTS_KEY);renderGpsEvents();});
renderGpsEvents();
function renderRows(vehicles){
 const visible=selectedGpsVehicle?vehicles.filter(v=>(v.vehicleNumber||v.name)===selectedGpsVehicle):vehicles;
 $("gpsVehicleList").innerHTML=visible.map(v=>{
  const ok=v.available&&Number.isFinite(Number(v.latitude))&&Number.isFinite(Number(v.longitude));
  const speed=v.speed==null?null:Number(v.speed);
  const movement=!ok?"Нет связи GPS":!Number.isFinite(speed)?"Нет данных о скорости":speed>3?"Движется":"Стоит";
  const ignition=typeof v.ignitionOn==="boolean"?(v.ignitionOn?'<span class="fuel-status good">Включено</span>':'<span class="fuel-status neutral">Выключено</span>'):"Нет данных";
  const gpsCell=ok?'<span class="fuel-status good">GPS получен</span>':'<span class="fuel-status neutral">Нет точки</span><small>'+safe(v.error||v.diagnostic||"Нет координат")+'</small>';
  return "<tr><td><b>"+safe(v.vehicleNumber||v.name)+"</b></td><td>"+safe(v.time?new Date(v.time).toLocaleString("ru-RU"):"—")+"</td><td>"+(v.mileageKm!=null?safe(Number(v.mileageKm).toLocaleString("ru-RU",{maximumFractionDigits:1})+" км"):"—")+"</td><td>"+(v.fuelLevel!=null?safe(Number(v.fuelLevel).toLocaleString("ru-RU",{maximumFractionDigits:1})+(v.fuelUnit==="%"?" %":v.fuelUnit==="л"?" л":"")):"—")+"</td><td>"+(v.fuelConsumption!=null?safe(Number(v.fuelConsumption).toLocaleString("ru-RU",{maximumFractionDigits:2})+" "+(v.fuelConsumptionUnit||"")):"—")+"</td><td>"+ignition+"</td><td>"+(speed==null?"—":safe(speed)+" км/ч")+"</td><td>"+(ok?Number(v.latitude).toFixed(5)+", "+Number(v.longitude).toFixed(5):"—")+"</td><td>"+safe(movement)+"<br>"+gpsCell+"</td></tr>";
 }).join("");
}
function renderGpsVehiclePicker(){
 const select=$("gpsVehicleSelect");if(!select)return;
 const current=selectedGpsVehicle;select.value=current;
}
function renderSelectedGpsVehicle(){
 const panel=$("gpsSelectedVehicleInfo");if(!panel)return;
 if(!selectedGpsVehicle){panel.textContent="Показаны все машины. Выбери одну, чтобы сфокусировать карту и таблицу на её последнем GPS-сигнале.";return;}
 const v=lastVehicles.find(x=>(x.vehicleNumber||x.name)===selectedGpsVehicle);
 if(!v){panel.textContent=selectedGpsVehicle+": GPS-данные пока не получены.";return;}
 const valid=v.available&&Number.isFinite(Number(v.latitude))&&Number.isFinite(Number(v.longitude));
 panel.innerHTML="<b>"+safe(selectedGpsVehicle)+"</b> · "+(valid?"Координаты: "+Number(v.latitude).toFixed(5)+", "+Number(v.longitude).toFixed(5):"Нет актуальной GPS-точки")+" · Скорость: "+(v.speed==null?"—":safe(v.speed)+" км/ч")+" · Последний сигнал: "+safe(v.time?new Date(v.time).toLocaleString("ru-RU"):"нет времени");
}
const gpsVehicleSelect=$("gpsVehicleSelect");
if(gpsVehicleSelect)gpsVehicleSelect.addEventListener("change",()=>{
 selectedGpsVehicle=gpsVehicleSelect.value||"";
 renderRows(lastVehicles);renderSelectedGpsVehicle();drawMarkers();
});
async function load(){
 if(loading)return;loading=true;lastAttempt=Date.now();status("Запрашиваю актуальные данные у GPStat…");
 $("gpsVehicleList").innerHTML='<tr><td colspan="9">Получение данных…</td></tr>';
 try{
  if(!client)throw new Error("Не загрузилась библиотека подключения. Перезагрузи страницу.");
  const {data,error}=await client.functions.invoke("fleet-gps",{body:{}});
  if(error){let detail=error.message;try{const raw=await error.context.text();let b;try{b=JSON.parse(raw)}catch{}if(b?.error)detail+=" — "+b.error;if(b?.providerError)detail+="; GPStat: "+String(b.providerError).slice(0,250);if(b?.stage)detail+=" (этап: "+b.stage+")";if(!b)detail+="; "+raw.slice(0,500);}catch{}throw new Error(detail);}
  if(data?.error||data?.success===false)throw new Error(data.error||"GPStat не подтвердил запрос");
  const vehicles=Array.isArray(data?.vehicles)?data.vehicles:[];
  if(!vehicles.length)throw new Error("GPStat вернул пустой список машин.");
  const order=["М232ОТ716","М243ОТ716","М852ОХ716","М874ОХ716","М903ОХ716","Х033ТЕ716","Х561ТВ716"];
  vehicles.sort((a,b)=>{const ai=order.indexOf(a.vehicleNumber||a.name),bi=order.indexOf(b.vehicleNumber||b.name);return (ai<0?99:ai)-(bi<0?99:bi);});
  lastVehicles=vehicles;recordGpsEvents(vehicles);renderGpsVehiclePicker();renderRows(vehicles);renderSelectedGpsVehicle();renderFleetOverview(vehicles);
  if(typeof window.updateFleetMileageFromGps==="function")window.updateFleetMileageFromGps(vehicles);
  if(gpsPageVisible())drawMarkers();
  const valid=vehicles.filter(v=>v.available&&Number.isFinite(Number(v.latitude))&&Number.isFinite(Number(v.longitude))).length;
  status("Получены координаты: "+valid+" из "+vehicles.length+" машин.");
  $("gpsUpdated").textContent="Обновлено: "+new Date(data.updatedAt||Date.now()).toLocaleString("ru-RU")+" · автообновление каждые 15 минут";
  lastLoaded=Date.now();
 }catch(e){status("Ошибка GPS: "+e.message,true);if(!$("gpsVehicleList").innerHTML.trim())$("gpsVehicleList").innerHTML='<tr><td colspan="9">Данные GPS не получены.</td></tr>';}
 finally{loading=false;}
}
const refresh=$("gpsRefresh");if(refresh)refresh.addEventListener("click",()=>{lastAttempt=0;load();});
const gpsNav=document.querySelector('[data-page="gps"]');
if(gpsNav)gpsNav.addEventListener("click",()=>setTimeout(()=>{if(gpsPageVisible()){initMap();drawMarkers();if(!lastLoaded||Date.now()-lastLoaded>=AUTO_REFRESH_MS)load();}},180));
setInterval(()=>{if(!document.hidden&&(!lastAttempt||Date.now()-lastAttempt>=AUTO_REFRESH_MS))load();},15000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&(!lastAttempt||Date.now()-lastAttempt>=AUTO_REFRESH_MS))load();});
setTimeout(load,1200);
})();