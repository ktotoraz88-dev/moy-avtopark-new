(()=>{"use strict";
const $=id=>document.getElementById(id);
let map=null,layer=null,lastCode="";
function status(s,bad=false){const e=$("gpsMessage");if(e){e.textContent=s;e.className="message"+(bad?" error":"");}}
function initMap(){if(!window.L||map)return;map=L.map("gpsMap").setView([55.75,37.61],4);L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(map);layer=L.layerGroup().addTo(map);}
function safe(v){return String(v??"—").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));}
async function load(){const code=$("gpsAccessCode").value.trim();if(!code){status("Введите серверный код доступа.",true);return;}status("Запрашиваю актуальные сообщения у GPStat…");$("gpsVehicleList").innerHTML='<tr><td colspan="5">Получение данных…</td></tr>';
try{const {data,error}=await window.supabase.createClient("https://tmojdzjbjdjsltpbbpbn.supabase.co","sb_publishable_38HFD0PHkhVhTvSiYxMY4Q_AIi7ZNos").functions.invoke("fleet-gps",{body:{accessCode:code}});
if(error)throw new Error(error.message);if(data?.error)throw new Error(data.error);
const vehicles=Array.isArray(data?.vehicles)?data.vehicles:[];if(!vehicles.length)throw new Error("Провайдер вернул пустой список транспорта.");
initMap();layer.clearLayers();const valid=[];
$("gpsVehicleList").innerHTML=vehicles.map(v=>{const ok=v.available&&Number.isFinite(v.latitude)&&Number.isFinite(v.longitude);if(ok){valid.push(v);const marker=L.marker([v.latitude,v.longitude]).addTo(layer);marker.bindPopup("<b>"+safe(v.name)+"</b><br>"+safe(v.time)+"<br>Скорость: "+safe(v.speed)+" км/ч");}
return "<tr><td><b>"+safe(v.name)+"</b></td><td>"+safe(v.time?new Date(v.time).toLocaleString("ru-RU"):"—")+"</td><td>"+(ok?safe(v.speed)+" км/ч":"—")+"</td><td>"+(ok?Number(v.latitude).toFixed(5)+", "+Number(v.longitude).toFixed(5):"—")+"</td><td>"+(ok?'<span class="fuel-status good">GPS получен</span>':'<span class="fuel-status neutral">Нет свежей точки</span>')+"</td></tr>";}).join("");
if(valid.length){map.fitBounds(L.latLngBounds(valid.map(v=>[v.latitude,v.longitude])).pad(.18),{maxZoom:12});status("Получены координаты: "+valid.length+" из "+vehicles.length+" машин.");}else{map.setView([55.75,37.61],4);status("Транспорт найден, свежие координаты в ответе отсутствуют.",true);}
$("gpsUpdated").textContent="Ответ сервера: "+new Date(data.updatedAt||Date.now()).toLocaleString("ru-RU");lastCode=code;
}catch(e){$("gpsVehicleList").innerHTML='<tr><td colspan="5">Данные GPS не получены.</td></tr>';status("Ошибка GPS: "+e.message+" Проверьте код GPS_VIEW_CODE в Supabase и доступ API.",true);}
}
$("gpsUnlock").addEventListener("click",load);$("gpsRefresh").addEventListener("click",load);
document.querySelector('[data-page="gps"]').addEventListener("click",()=>{setTimeout(()=>{if(map)map.invalidateSize();else initMap();},120);});
})();