(()=>{"use strict";
const $=id=>document.getElementById(id);
let map=null,layer=null,loading=false,lastLoaded=0,lastAttempt=0,lastVehicles=[];
const AUTO_REFRESH_MS=15*60*1000;
const HISTORY_KEY="moyAvtoparkGpsHistoryV1";
let historyMap=null,historyLayer=null;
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
 for(const v of lastVehicles){if(v.available&&Number.isFinite(Number(v.latitude))&&Number.isFinite(Number(v.longitude))){
  valid.push(v);const marker=L.marker([Number(v.latitude),Number(v.longitude)]).addTo(layer);
  marker.bindPopup("<b>"+safe(v.vehicleNumber||v.name)+"</b><br>"+safe(v.time?new Date(v.time).toLocaleString("ru-RU"):"—")+"<br>Скорость: "+safe(v.speed??"—")+" км/ч");
 }}
 if(valid.length)map.fitBounds(L.latLngBounds(valid.map(v=>[Number(v.latitude),Number(v.longitude)])).pad(.18),{maxZoom:12});
 else map.setView([55.75,37.61],4);
 setTimeout(()=>map&&map.invalidateSize(),100);
}
function localDay(d){return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");}
function readHistory(){try{const x=JSON.parse(localStorage.getItem(HISTORY_KEY)||"[]");return Array.isArray(x)?x:[];}catch{return [];}}
function recordRoutePoints(vehicles){
 const history=readHistory();let added=0;
 for(const v of vehicles){
  const plate=String(v.vehicleNumber||v.name||"");
  if(!v.available||!plate||!Number.isFinite(Number(v.latitude))||!Number.isFinite(Number(v.longitude)))continue;
  const stamp=Date.parse(v.time||"");if(!Number.isFinite(stamp))continue;
  const key=plate+"|"+stamp;
  if(history.some(p=>p.key===key))continue;
  history.push({key,vehicle:plate,time:new Date(stamp).toISOString(),lat:Number(v.latitude),lon:Number(v.longitude),speed:v.speed==null?null:Number(v.speed)});
  added++;
 }
 if(added){history.sort((a,b)=>Date.parse(a.time)-Date.parse(b.time));if(history.length>20000)history.splice(0,history.length-20000);try{localStorage.setItem(HISTORY_KEY,JSON.stringify(history));}catch(e){const msg=$("gpsHistoryMessage");if(msg)msg.textContent="Не удалось сохранить историю: возможно, переполнено хранилище браузера.";}}
 return added;
}
function initHistoryMap(){
 const el=$("gpsHistoryMap");if(!el||!gpsPageVisible())return false;
 if(historyMap){historyMap.invalidateSize();return true;}
 if(!window.L){el.innerHTML='<div style="padding:18px;color:#657187">Карта истории недоступна: библиотека карты не загрузилась.</div>';return false;}
 try{historyMap=L.map(el).setView([55.75,37.61],4);L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(historyMap);historyLayer=L.layerGroup().addTo(historyMap);return true;}
 catch(e){el.textContent="Не удалось открыть карту истории: "+e.message;return false;}
}
function showRouteHistory(){
 const vehicle=$("gpsHistoryVehicle")?.value||"";
 const date=$("gpsHistoryDate")?.value||new Date().toISOString().slice(0,10);
 const points=readHistory().filter(p=>p.vehicle===vehicle&&localDay(new Date(p.time))===date).sort((a,b)=>Date.parse(a.time)-Date.parse(b.time));
 const msg=$("gpsHistoryMessage"),table=$("gpsHistoryTable");
 if(msg)msg.textContent=points.length?"Точек маршрута: "+points.length+". Данные хранятся только в этом браузере.":"За эту дату сохранённых GPS-точек нет.";
 if(table)table.innerHTML=points.length?points.slice().reverse().map((p,i)=>"<tr><td>"+safe(new Date(p.time).toLocaleString("ru-RU"))+"</td><td>"+(p.speed==null?"—":safe(p.speed)+" км/ч")+"</td><td>"+p.lat.toFixed(5)+", "+p.lon.toFixed(5)+"</td><td>"+(p.speed!=null&&p.speed<=3?"Стоянка по скорости":"Движение / точка")+"</td></tr>").join(""):'<tr><td colspan="4">Нет точек за выбранную дату.</td></tr>';
 if(!gpsPageVisible()||!initHistoryMap()||!historyLayer)return;
 historyLayer.clearLayers();
 if(!points.length){historyMap.setView([55.75,37.61],4);return;}
 const coords=points.map(p=>[p.lat,p.lon]);
 if(points.length>1)L.polyline(coords,{color:"#2563eb",weight:5,opacity:.85}).addTo(historyLayer);
 points.forEach((p,i)=>{
  const marker=L.circleMarker([p.lat,p.lon],{radius:i===0||i===points.length-1?7:4,color:p.speed!=null&&p.speed<=3?"#d97706":"#2563eb",fillOpacity:.9}).addTo(historyLayer);
  marker.bindPopup("<b>"+safe(vehicle)+"</b><br>"+safe(new Date(p.time).toLocaleString("ru-RU"))+"<br>Скорость: "+safe(p.speed??"—")+" км/ч"+(i===0?"<br>Первая точка":i===points.length-1?"<br>Последняя точка":""));
 });
 historyMap.fitBounds(L.latLngBounds(coords).pad(.2),{maxZoom:15});
 setTimeout(()=>historyMap&&historyMap.invalidateSize(),100);
}
function setupRouteHistory(){
 const vehicle=$("gpsHistoryVehicle"),date=$("gpsHistoryDate"),button=$("gpsHistoryShow");
 if(!vehicle||!date||!button)return;
 const plates=["М232ОТ716","М243ОТ716","М852ОХ716","М874ОХ716","М903ОХ716","Х033ТЕ716","Х561ТВ716"];
 vehicle.innerHTML=plates.map(p=>'<option value="'+p+'">'+p+'</option>').join("");
 date.value=localDay(new Date());
 button.addEventListener("click",showRouteHistory);
 vehicle.addEventListener("change",showRouteHistory);
 date.addEventListener("change",showRouteHistory);
}
function renderRows(vehicles){
 $("gpsVehicleList").innerHTML=vehicles.map(v=>{
  const ok=v.available&&Number.isFinite(Number(v.latitude))&&Number.isFinite(Number(v.longitude));
  const speed=v.speed==null?null:Number(v.speed);
  const movement=!ok?"Нет связи GPS":!Number.isFinite(speed)?"Нет данных о скорости":speed>3?"Движется":"Стоит";
  const ignition=typeof v.ignitionOn==="boolean"?(v.ignitionOn?'<span class="fuel-status good">Включено</span>':'<span class="fuel-status neutral">Выключено</span>'):"Нет данных";
  const gpsCell=ok?'<span class="fuel-status good">GPS получен</span>':'<span class="fuel-status neutral">Нет точки</span><small>'+safe(v.error||v.diagnostic||"Нет координат")+'</small>';
  return "<tr><td><b>"+safe(v.vehicleNumber||v.name)+"</b></td><td>"+safe(v.time?new Date(v.time).toLocaleString("ru-RU"):"—")+"</td><td>"+(v.mileageKm!=null?safe(Number(v.mileageKm).toLocaleString("ru-RU",{maximumFractionDigits:1})+" км"):"—")+"</td><td>"+(v.fuelLevel!=null?safe(Number(v.fuelLevel).toLocaleString("ru-RU",{maximumFractionDigits:1})+(v.fuelUnit==="%"?" %":v.fuelUnit==="л"?" л":"")):"—")+"</td><td>"+(v.fuelConsumption!=null?safe(Number(v.fuelConsumption).toLocaleString("ru-RU",{maximumFractionDigits:2})+" "+(v.fuelConsumptionUnit||"")):"—")+"</td><td>"+ignition+"</td><td>"+(speed==null?"—":safe(speed)+" км/ч")+"</td><td>"+(ok?Number(v.latitude).toFixed(5)+", "+Number(v.longitude).toFixed(5):"—")+"</td><td>"+safe(movement)+"<br>"+gpsCell+"</td></tr>";
 }).join("");
}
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
  lastVehicles=vehicles;recordRoutePoints(vehicles);renderRows(vehicles);
  if(typeof window.updateFleetMileageFromGps==="function")window.updateFleetMileageFromGps(vehicles);
  if(gpsPageVisible())drawMarkers();
  const valid=vehicles.filter(v=>v.available&&Number.isFinite(Number(v.latitude))&&Number.isFinite(Number(v.longitude))).length;
  status("Получены координаты: "+valid+" из "+vehicles.length+" машин.");
  $("gpsUpdated").textContent="Обновлено: "+new Date(data.updatedAt||Date.now()).toLocaleString("ru-RU")+" · автообновление каждые 15 минут";
  lastLoaded=Date.now();
 }catch(e){status("Ошибка GPS: "+e.message,true);if(!$("gpsVehicleList").innerHTML.trim())$("gpsVehicleList").innerHTML='<tr><td colspan="9">Данные GPS не получены.</td></tr>';}
 finally{loading=false;}
}
setupRouteHistory();
const refresh=$("gpsRefresh");if(refresh)refresh.addEventListener("click",()=>{lastAttempt=0;load();});
const gpsNav=document.querySelector('[data-page="gps"]');
if(gpsNav)gpsNav.addEventListener("click",()=>setTimeout(()=>{if(gpsPageVisible()){initMap();drawMarkers();showRouteHistory();if(!lastLoaded||Date.now()-lastLoaded>=AUTO_REFRESH_MS)load();}},180));
setInterval(()=>{if(!document.hidden&&(!lastAttempt||Date.now()-lastAttempt>=AUTO_REFRESH_MS))load();},15000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&(!lastAttempt||Date.now()-lastAttempt>=AUTO_REFRESH_MS))load();});
setTimeout(load,1200);
})();