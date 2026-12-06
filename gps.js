(()=>{"use strict";
const $=id=>document.getElementById(id);
let map=null,layer=null,loading=false,lastLoaded=0;
const AUTO_REFRESH_MS=15*60*1000;
function status(s,bad=false){const e=$("gpsMessage");if(e){e.textContent=s;e.className="message"+(bad?" error":"");}}
function initMap(){if(!window.L||map)return;map=L.map("gpsMap").setView([55.75,37.61],4);L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(map);layer=L.layerGroup().addTo(map);}
function safe(v){return String(v??"—").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));}
async function load(){if(loading)return;loading=true;status("Запрашиваю актуальные сообщения у GPStat…");$("gpsVehicleList").innerHTML='<tr><td colspan="7">Получение данных…</td></tr>';
try{const {data,error}=await window.supabase.createClient("https://tmojdzjbjdjsltpbbpbn.supabase.co","sb_publishable_38HFD0PHkhVhTvSiYxMY4Q_AIi7ZNos").functions.invoke("fleet-gps",{body:{}});
if(error){let detail=error.message;try{const raw=await error.context.text();let body;try{body=JSON.parse(raw)}catch{}if(body?.error)detail+=" — "+body.error;if(body?.providerError)detail+="; ответ GLONASSSoft: "+String(body.providerError).slice(0,400);if(body?.providerErrorStatus!=null)detail+="; ErrorStatus: "+String(body.providerErrorStatus);if(body?.stage)detail+=" (этап: "+body.stage+")";if(body?.responseShape)detail+="; responseShape: "+body.responseShape;if(body?.responsePreview)detail+="; responsePreview: "+JSON.stringify(body.responsePreview).slice(0,900);if(!body)detail+="; raw: "+raw.slice(0,900);}catch(e){detail+="; diagnostics read failed: "+String(e).slice(0,120)}throw new Error(detail);}if(data?.error)throw new Error(data.error);
const vehicles=Array.isArray(data?.vehicles)?data.vehicles:[];if(typeof window.updateFleetMileageFromGps==="function")window.updateFleetMileageFromGps(vehicles);if(!vehicles.length)throw new Error("Провайдер вернул пустой список транспорта.");
initMap();layer.clearLayers();const valid=[];
$("gpsVehicleList").innerHTML=vehicles.map(v=>{const ok=v.available&&Number.isFinite(v.latitude)&&Number.isFinite(v.longitude);if(ok){valid.push(v);const marker=L.marker([v.latitude,v.longitude]).addTo(layer);marker.bindPopup("<b>"+safe(v.vehicleNumber||v.name)+"</b><br>"+safe(v.time)+"<br>Скорость: "+safe(v.speed)+" км/ч");}
const statusCell=ok?'<span class="fuel-status good">GPS получен</span>':'<span class="fuel-status neutral">Нет точки</span><small>'+safe(v.error||v.diagnostic||(v.rawMessageCount!=null?"Сообщений в ответе: "+v.rawMessageCount:"Причина не уточнена"))+'</small>';
return "<tr><td><b>"+safe(v.vehicleNumber||v.name)+"</b></td><td>"+safe(v.time?new Date(v.time).toLocaleString("ru-RU"):"—")+"</td><td>"+(v.mileageKm!=null?safe(Number(v.mileageKm).toLocaleString("ru-RU",{maximumFractionDigits:1})+" км"):"—")+"</td><td>"+(v.fuelLevel!=null?safe(Number(v.fuelLevel).toLocaleString("ru-RU",{maximumFractionDigits:1})+(v.fuelUnit==="%"?" %":v.fuelUnit==="л"?" л":"")):"—")+"</td><td>"+(ok?safe(v.speed)+" км/ч":"—")+"</td><td>"+(ok?Number(v.latitude).toFixed(5)+", "+Number(v.longitude).toFixed(5):"—")+"</td><td>"+statusCell+"</td></tr>";}).join("");
if(valid.length){map.fitBounds(L.latLngBounds(valid.map(v=>[v.latitude,v.longitude])).pad(.18),{maxZoom:12});status("Получены координаты: "+valid.length+" из "+vehicles.length+" машин.");}else{map.setView([55.75,37.61],4);const diag=vehicles.find(v=>v.diagnostic||v.error);status("GPStat ответил, но координат не распознано."+ (diag?" Диагностика: "+(diag.error||diag.diagnostic):""),true);}
$("gpsUpdated").textContent="Обновлено: "+new Date(data.updatedAt||Date.now()).toLocaleString("ru-RU")+" · автообновление каждые 15 минут";lastLoaded=Date.now();
}catch(e){$("gpsVehicleList").innerHTML='<tr><td colspan="7">Данные GPS не получены.</td></tr>';status("Ошибка GPS: "+e.message,true);}finally{loading=false;}
}
$("gpsRefresh").addEventListener("click",load);
document.querySelector('[data-page="gps"]').addEventListener("click",()=>{setTimeout(()=>{if(map)map.invalidateSize();else initMap();if(!lastLoaded||Date.now()-lastLoaded>=AUTO_REFRESH_MS)load();},120);});
setInterval(()=>{const page=$("page-gps");if(page&&page.classList.contains("active")&&(!lastLoaded||Date.now()-lastLoaded>=AUTO_REFRESH_MS))load();},60000);
})();