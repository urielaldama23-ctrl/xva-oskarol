/*
  app.js - Lógica Final del Control de Acceso (VERSIÓN DEFINITIVA Y UNIFICADA)
  - ¡Esta versión soluciona todos los bugs reportados, incluyendo la persistencia del ID!
*/

// ------------------------------------------------------------------
// 🔥 CONFIGURACIÓN E INICIALIZACIÓN DE FIREBASE (GLOBAL) 🔥
// ------------------------------------------------------------------
const firebaseConfig = {
  apiKey: "AIzaSyDQ0JHwWffo-_7CmDumSbeTWSmmw42Kghc",
  authDomain: "karolxv-4e308.firebaseapp.com",
  databaseURL: "https://karolxv-4e308-default-rtdb.firebaseio.com",
  projectId: "karolxv-4e308",
  storageBucket: "karolxv-4e308.firebasestorage.app",
  messagingSenderId: "39339036091",
  appId: "1:39339036091:web:63242a49d57bdbbe9bc89e"
};

if (typeof firebase !== 'undefined') {
    firebase.initializeApp(firebaseConfig);
    var dbRef = firebase.database().ref('invitados'); 
} else {
    console.error("Firebase no está cargado. Asegúrate de incluir los scripts de Firebase en tu HTML.");
    var dbRef = null;
}

const CONTROL_PASSWORD = "karol2025";
const AUTH_STORAGE_KEY = "xv_karol_auth_token"; 

const MAP_URL_ANDROID = "https://maps.app.goo.gl/acR3qMNNWfpp73kWA";
const MAP_URL_IOS = "https://maps.apple/p/~sQs7w40wYCbXU";

function qs(sel){return document.querySelector(sel)}
let data = []; 
let html5QrCode = null; 
// scannedId: Almacena el ID decodificado por el escáner QR. ¡Lo usaremos como respaldo!
let scannedId = null; 

// Elementos de control declarados globalmente para evitar problemas de ámbito
let markBtn = null;
let arrivalSelect = null;
let refreshBtn = null; 

const cleanId = (str) => String(str || '').replace(/^0+/, '');

// Función de carga de datos desde Firebase (GLOBAL)
async function fetchDataFirebase(){
  if (!dbRef) return [];
  try{
    const snapshot = await dbRef.once('value');
    if (snapshot.exists()) {
      const guestsObject = snapshot.val();
      const guestsArray = Object.keys(guestsObject).map(key => {
        return { ID: key, ...guestsObject[key] };
      });
      data = guestsArray; 
      return guestsArray;
    } else {
      data = [];
      return [];
    }
  }catch(e){
    console.error("Error cargando datos de Firebase. Revisa las reglas de seguridad:", e);
    data = [];
    return [];
  }
}

// ----------------------------------------------------
// FUNCIONES DE CONTROL (GLOBALES)
// ----------------------------------------------------

function getGuestState(guest){
    const total = Number(guest.Total_Permitido || 0);
    const usados = Number(guest.Accesos_Usados || 0);
    if (usados >= total && total > 0) return "Límite Alcanzado";
    if (usados > 0) return `Parcialmente (${usados} de ${total})`;
    return "Pendiente";
}

function renderSummary(){
  const totalSpan = qs("#total");
  const arrivedSpan = qs("#arrived");
  const pendingSpan = qs("#pending");
  
  const totalPersonas = data.reduce((s, g)=> s + Number(g.Total_Permitido || 0), 0);
  const llegados = data.reduce((s,g)=> s + Number(g.Accesos_Usados || 0), 0);
  
  if (totalSpan) totalSpan.textContent = totalPersonas;
  if (arrivedSpan) arrivedSpan.textContent = llegados;
  if (pendingSpan) pendingSpan.textContent = Math.max(0, totalPersonas - llegados);
}

function renderList(){
  const tableBody = qs("#guest-table-list tbody");
  if (!tableBody) return;
  
  tableBody.innerHTML = "";
  data.forEach(d=>{
    const stateText = getGuestState(d);
    const tr = document.createElement("tr");
    tr.innerHTML = `<td>${d.ID||""}</td><td>${d.Nombre||d.Name||""}</td><td>${d.Mesa||""}</td><td>${d.Total_Permitido||""}</td><td>${stateText}</td>`;
    tableBody.appendChild(tr);
  });
}

function loadGuestFromQuery(){
  const params = new URLSearchParams(location.search);
  const id = params.get("id");
  if(!id) return null;
  return data.find(g => cleanId(g.ID) === cleanId(id));
}

function showGuest(g){
  const gname = qs("#g-name");
  const gtable = qs("#g-table");
  const gcount = qs("#g-count");
  const gstate = qs("#g-state");
  
  if(!gname) return; 

  gname.textContent = g.Nombre || g.Name || "";
  gtable.textContent = g.Mesa || "";
  gcount.textContent = `${g.Accesos_Usados || 0} / ${g.Total_Permitido || '?'}`; 
  gstate.textContent = getGuestState(g);
  
  const total = Number(g.Total_Permitido || 0); 
  const usados = Number(g.Accesos_Usados || 0); 
  const remaining = total - usados;
  
  const isFull = remaining <= 0;
  if(markBtn) markBtn.disabled = isFull;
  if(arrivalSelect) arrivalSelect.disabled = isFull;
  if(markBtn) markBtn.textContent = isFull ? "❌ Límite Alcanzado" : "🔢 Registrar Llegadas";
  if(markBtn) markBtn.dataset.currentId = g.ID; 

  if(arrivalSelect){
    arrivalSelect.innerHTML = "";
    if(remaining > 0){
        for(let i = 1; i <= remaining; i++){
            const option = document.createElement("option");
            option.value = i;
            option.textContent = `${i} persona${i > 1 ? 's' : ''}`;
            arrivalSelect.appendChild(option);
        }
    } else {
      arrivalSelect.innerHTML = `<option value="0">0 personas restantes</option>`;
    }
  }
}

function startScanner(){
    if(typeof Html5Qrcode === 'undefined') {
        console.error("Librería Html5Qrcode no cargada. No se puede iniciar el escáner.");
        return;
    }

    if(html5QrCode) {
        try { html5QrCode.stop(); } catch (e) { /* ignore error */ } 
    }
    
    html5QrCode = new Html5Qrcode("reader");

    const config = { fps: 10, qrbox: { width: 250, height: 250 } };
    
    html5QrCode.start(
        { facingMode: "environment" },
        config,
        (decodedText, decodedResult) => {
            scannedId = decodedText; // Guarda el ID globalmente
            html5QrCode.stop().then(() => {
                loadGuestFromScannedId(scannedId);
            }).catch(err => {
                console.error("Error al detener el escáner:", err);
            });
        },
        (errorMessage) => { /* Falla (silencioso) */ }
    ).catch((err) => {
        console.error("Error al iniciar la cámara:", err);
    });
}

function loadGuestFromScannedId(id){
    const guest = data.find(g => cleanId(g.ID) === cleanId(id)); 
    
    if(guest){
        showGuest(guest);
    } else {
        alert(`ID "${id}" no encontrado en la lista.`);
        showGuest({ ID: id, Nombre: `ID ${id} No Encontrado`, Mesa: "—", Total_Permitido: 0, Accesos_Usados: 0 }); 
    }
    return guest;
}

// Chequeo de persistencia de contraseña
function checkAuth(){ return localStorage.getItem(AUTH_STORAGE_KEY) === "true"; }

// Función de autenticación (GLOBAL)
function setAuthenticated(){
    localStorage.setItem(AUTH_STORAGE_KEY, "true");
    if(qs("#auth")) qs("#auth").style.display = "none";
    if(qs("#panel")) qs("#panel").style.display = "block";
    
    renderList(); 
    renderSummary();
    const g = loadGuestFromQuery();
    if(g) showGuest(g);
    startScanner();
}


// ----------------------------------------------------
// LÓGICA DE INICIALIZACIÓN (index.html)
// ----------------------------------------------------

if(location.pathname.endsWith("index.html") || location.pathname === "/" || location.pathname.endsWith("/")){
  (async ()=>{
    const params = new URLSearchParams(location.search);
    const id = params.get("id");
    const btnMaps = qs("#open-maps");
    const btnControl = qs("#modo-control");
    const nameSpan = qs("#guest-name");
    const tableSpan = qs("#guest-table");
    const countSpan = qs("#guest-count");

    await fetchDataFirebase(); 
    let guest = null;
    if(id){
      guest = data.find(g => cleanId(g.ID) === cleanId(id));
    }
    
    if(!guest) guest = {Nombre:"Invitado",Mesa:"—",Total_Permitido:"—"}; 

    nameSpan.textContent = guest.Nombre || guest.Name || guest.nombre || "Invitado";
    tableSpan.textContent = guest.Mesa || guest.Table || "—";
    countSpan.textContent = guest.Total_Permitido || "—"; 
    
    if(btnMaps){
        btnMaps.addEventListener("click", ()=>{
          const ua = navigator.userAgent || "";
          if(/iPhone|iPad|iPod/.test(ua)){
            window.location.href = MAP_URL_IOS;
          } else {
            window.location.href = MAP_URL_ANDROID;
          }
        });
    }

    if(btnControl){
        btnControl.addEventListener("click", ()=>{
            location.href = "control.html?id=" + (id || "");
        });
    }
    
  })();
}

// ----------------------------------------------------
// LÓGICA DE INICIALIZACIÓN (control.html)
// ----------------------------------------------------

if(location.pathname.endsWith("control.html")){
  (async ()=>{
    // Elementos de la página de control 
    const btnAuth = qs("#btn-auth");
    const pwdInput = qs("#pwd");
    
    // Asignamos los elementos a las variables globales
    markBtn = qs("#mark-arrived");
    refreshBtn = qs("#refresh");
    arrivalSelect = qs("#arrival-count-select");

    // 1. Lógica de autenticación (persistencia)
    if (checkAuth()) { 
        setAuthenticated(); 
    } else {
        if(btnAuth){
            btnAuth.addEventListener("click", ()=>{
                const val = pwdInput.value.trim();
                if(val === CONTROL_PASSWORD){ setAuthenticated(); } 
                else { alert("Contraseña incorrecta."); }
            });
        }
    }

    // 2. Inicialización de datos y vista
    await fetchDataFirebase(); 
    
    if (!checkAuth()) {
        renderList();
        renderSummary();
        const g = loadGuestFromQuery();
        if(g) showGuest(g);
    }
    
    // 3. Eventos
    if(refreshBtn){
        refreshBtn.addEventListener("click", async ()=>{
            await fetchDataFirebase(); 
            renderList();
            renderSummary();
            const idToReload = scannedId || markBtn.dataset.currentId;
            if (idToReload) {
                const g = loadGuestFromScannedId(idToReload); 
                if(g) showGuest(g);
            }
            startScanner();
        });
    }

    // LÓGICA DE ACCESO MÚLTIPLE (LECTURA DEL SELECTOR Y GUARDADO)
    if(markBtn){
        markBtn.addEventListener("click", async ()=>{
            
            // ⭐ ÚLTIMA CORRECCIÓN: Usar el ID del botón O el ID escaneado como respaldo.
            const currentGuestId = markBtn.dataset.currentId || scannedId; 
            
            if (!currentGuestId || String(currentGuestId).includes('No Encontrado')) {
                alert("Error: No hay invitado seleccionado. Escanea un QR o usa el link directo.");
                return;
            }

            const g = data.find(guest => cleanId(guest.ID) === cleanId(currentGuestId));

            if(!g){ 
                alert("Error: No se pudo identificar al invitado para registrar la llegada (Búsqueda fallida)."); 
                return; 
            }
            
            const total = Number(g.Total_Permitido || 0); 
            let usados = Number(g.Accesos_Usados || 0); 
            
            const cantidad = parseInt(arrivalSelect.value); 
            
            if (isNaN(cantidad) || cantidad <= 0 || cantidad > (total - usados)) {
                alert("Error: Selecciona una cantidad válida.");
                return;
            }

            usados += cantidad;
            const updateData = { Accesos_Usados: usados };
            
            try {
                await firebase.database().ref('invitados/' + g.ID).update(updateData);
                
                g.Accesos_Usados = usados; 
                const left = total - usados;
                
                let mensaje = `✅ ${cantidad} persona${cantidad > 1 ? 's' : ''} ingresada${cantidad > 1 ? 's' : ''}. Quedan ${left} accesos.`;
                if (left <= 0) {
                    mensaje = `🎉 Ingreso completado. El QR queda inhabilitado.`;
                }
                alert(mensaje);

                await fetchDataFirebase(); 
                renderList();
                renderSummary();
                showGuest(g); 
                
            } catch (e) {
                alert("Error al actualizar la base de datos de Firebase: " + e.message);
            }

            startScanner(); 
        });
    }
    
  })();
}