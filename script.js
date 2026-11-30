
// ========================================
// ELEMENTOS HTML
// ========================================

const welcomeScreen = document.getElementById("welcome-screen");
const welcomeButton = document.getElementById("welcome-button");
const adminLoginForm = document.getElementById("admin-login");
const appShell = document.getElementById("app-shell");
const signOutButton = document.getElementById("sign-out");

const recordForm = document.getElementById("record-form");
const formMessage = document.getElementById("form-message");
const recordsList = document.getElementById("records-list");

const sectorTabs = Array.from(document.querySelectorAll(".sector-tab"));
const sectorCards = Array.from(document.querySelectorAll("[data-sector-select]"));

const sectorPicker = document.getElementById("sector-picker");
const accountWorkspace = document.getElementById("account-workspace");
const backToSectorsButton = document.getElementById("back-to-sectors");

const recordDateInput = document.getElementById("record-date");
const recordTimeInput = document.getElementById("record-time");

const formTitle = document.getElementById("form-title");
const submitRecordButton = document.getElementById("submit-record");
const cancelEditButton = document.getElementById("cancel-edit");

// ========================================
// VARIABLES
// ========================================

const SECTORS = [
  { id: "sector-1", name: "Sector 1" },
  { id: "sector-2", name: "Sector 2" },
  { id: "sector-3", name: "Sector 3" },
  { id: "sector-4", name: "Sector 4" },
  { id: "sector-5", name: "Sector 5" }
];

let activeSector = "sector-1";
let editingRecord = null;
let allRecords = [];

// ========================================
// COMUNICACIÓN CON EL SERVIDOR
// ========================================

async function apiRequest(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...options.headers
    }
  });

  let data;

  try {
    data = await response.json();
  } catch {
    data = {};
  }

  if (!response.ok) {
    if (response.status === 401 && url !== "/api/login") {
      showLoginScreen();
    }

    throw new Error(data.mensaje || "Ocurrió un error en el servidor.");
  }

  return data;
}

// ========================================
// FORMATO DE VALORES
// ========================================

function formatAmount(amount) {
  return new Intl.NumberFormat("es-CO", {
    maximumFractionDigits: 2
  }).format(Number(amount) || 0);
}

function getSectorName(sectorId) {
  return SECTORS.find(sector => sector.id === sectorId)?.name || "Sector";
}

function setFormMessage(message, type = "") {
  formMessage.textContent = message;
  formMessage.className = `form-message${type ? ` ${type}` : ""}`;
}

// ========================================
// FECHA Y HORA
// ========================================

function setDateAndTimeToNow() {
  const now = new Date();

  const pad = value => String(value).padStart(2, "0");

  recordDateInput.value =
    `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

  recordTimeInput.value =
    `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

// ========================================
// INICIO DE SESIÓN
// ========================================

function showLoginScreen() {
  appShell.hidden = true;
  welcomeScreen.hidden = false;

  signOutButton.hidden = true;
  adminLoginForm.hidden = true;
  welcomeButton.hidden = false;

  welcomeButton.focus();
}

function showApplication() {
  welcomeScreen.hidden = true;
  appShell.hidden = false;
  signOutButton.hidden = false;

  welcomeButton.hidden = true;
  adminLoginForm.hidden = true;

  showSectorPicker();
  loadRecords();
}

async function checkSession() {
  try {
    const data = await apiRequest("/api/sesion");

    if (data.autenticado) {
      showApplication();
    } else {
      showLoginScreen();
    }
  } catch (error) {
    showLoginScreen();
    console.error("No se pudo comprobar la sesión:", error.message);
  }
}

welcomeButton.addEventListener("click", () => {
  welcomeButton.hidden = true;
  adminLoginForm.hidden = false;

  document.getElementById("admin-email").focus();
});

adminLoginForm.addEventListener("submit", async event => {
  event.preventDefault();

  const email = document.getElementById("admin-email").value.trim();
  const password = document.getElementById("admin-password").value;

  const button = adminLoginForm.querySelector('button[type="submit"]');

  button.disabled = true;
  button.textContent = "Verificando...";

  try {
    await apiRequest("/api/login", {
      method: "POST",
      body: JSON.stringify({ email, password })
    });

    adminLoginForm.reset();
    showApplication();

  } catch (error) {
    alert(error.message);
  } finally {
    button.disabled = false;
    button.textContent = "Continuar al panel";
  }
});

// ========================================
// CERRAR SESIÓN
// ========================================

signOutButton.addEventListener("click", async () => {
  try {
    await apiRequest("/api/logout", {
      method: "POST"
    });

    allRecords = [];
    recordsList.replaceChildren();

    showLoginScreen();

  } catch (error) {
    alert(error.message);
  }
});

// ========================================
// SECTORES
// ========================================

function setActiveSector(sectorId) {
  if (editingRecord && editingRecord.sector !== sectorId) {
    resetRecordForm();
    setFormMessage("Edición cancelada al cambiar de sector.");
  }

  activeSector = sectorId;

  sectorTabs.forEach(tab => {
    const isActive = tab.dataset.sector === sectorId;

    tab.classList.toggle("active", isActive);
    tab.setAttribute("aria-selected", String(isActive));
    tab.tabIndex = isActive ? 0 : -1;
  });

  document.getElementById("sector-panel").setAttribute(
    "aria-labelledby",
    `tab-${sectorId}`
  );

  document.getElementById("active-sector-title").textContent =
    getSectorName(sectorId);

  document.getElementById("records-sector-name").textContent =
    getSectorName(sectorId);

  renderRecords();
}

function openSector(sectorId) {
  setActiveSector(sectorId);

  sectorPicker.hidden = true;
  accountWorkspace.hidden = false;

  document.getElementById("sector-panel").focus();
}

function showSectorPicker() {
  accountWorkspace.hidden = true;
  sectorPicker.hidden = false;

  sectorCards.find(card =>
    card.dataset.sectorSelect === activeSector
  )?.focus();
}

sectorCards.forEach(card => {
  card.addEventListener("click", () => {
    openSector(card.dataset.sectorSelect);
  });
});

sectorTabs.forEach((tab, index) => {
  tab.addEventListener("click", () => {
    setActiveSector(tab.dataset.sector);
  });

  tab.addEventListener("keydown", event => {
    let nextIndex = index;

    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % sectorTabs.length;
    }

    if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + sectorTabs.length) % sectorTabs.length;
    }

    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = sectorTabs.length - 1;

    if (nextIndex === index) return;

    event.preventDefault();

    sectorTabs[nextIndex].focus();
    setActiveSector(sectorTabs[nextIndex].dataset.sector);
  });
});

backToSectorsButton.addEventListener("click", showSectorPicker);

// ========================================
// CONSULTAR CLIENTES EN MYSQL
// ========================================

async function loadRecords() {
  try {
    allRecords = await apiRequest("/api/clientes");
    renderRecords();
  } catch (error) {
    setFormMessage(
      `No se pudieron cargar los registros: ${error.message}`,
      "error"
    );
  }
}

// ========================================
// RESUMEN GENERAL
// ========================================

function updateSummary(records) {
  const paidTotal = records.reduce(
    (sum, record) => sum + Number(record.paid),
    0
  );

  const owedTotal = records.reduce(
    (sum, record) => sum + Number(record.owed),
    0
  );

  document.getElementById("summary-count").textContent =
    String(records.length);

  document.getElementById("summary-paid").textContent =
    formatAmount(paidTotal);

  document.getElementById("summary-owed").textContent =
    formatAmount(owedTotal);
}

// ========================================
// MOSTRAR REGISTROS
// ========================================

function renderEmptyState() {
  const empty = document.createElement("div");
  empty.className = "empty-state";

  const icon = document.createElement("span");
  icon.className = "empty-icon";
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = "＋";

  const title = document.createElement("h4");
  title.textContent = "Todavía no hay registros";

  const description = document.createElement("p");
  description.textContent = "Agrega los datos de la persona para empezar.";

  empty.append(icon, title, description);

  return empty;
}

function createDetail(label, value, extraClass = "") {
  const detail = document.createElement("div");
  detail.className = `record-detail ${extraClass}`.trim();

  const detailLabel = document.createElement("span");
  detailLabel.textContent = label;

  const detailValue = document.createElement("strong");
  detailValue.textContent = value;

  detail.append(detailLabel, detailValue);

  return detail;
}

function createRecordCard(record) {
  const card = document.createElement("article");
  card.className = "record-card";

  const content = document.createElement("div");
  content.className = "record-content";

  const titleRow = document.createElement("div");
  titleRow.className = "record-title-row";

  const name = document.createElement("h4");
  name.className = "record-name";
  name.textContent = record.person;

  const sectorTag = document.createElement("span");
  sectorTag.className = "record-sector";
  sectorTag.textContent = getSectorName(record.sector);

  titleRow.append(name, sectorTag);

  const details = document.createElement("div");
  details.className = "record-details";

  details.append(
    createDetail("Pagó", formatAmount(record.paid)),
    createDetail("Debe", formatAmount(record.owed)),
    createDetail("Total de la cuenta", formatAmount(record.total), "record-total"),
    createDetail("Fecha y hora", `${record.date} · ${record.time}`)
  );

  if (record.phone) {
    const phoneDetail = document.createElement("div");
    phoneDetail.className = "record-detail record-phone";

    const phoneLabel = document.createElement("span");
    phoneLabel.textContent = "Teléfono";

    const phoneLink = document.createElement("a");
    phoneLink.href = `tel:${record.phone.replace(/[^\d+]/g, "")}`;
    phoneLink.textContent = record.phone;

    phoneDetail.append(phoneLabel, phoneLink);
    details.append(phoneDetail);
  }

  const actions = document.createElement("div");
  actions.className = "record-actions";

  const paymentButton = document.createElement("button");
  paymentButton.className = "edit-button";
  paymentButton.type = "button";
  paymentButton.textContent = "Registrar abono";

  paymentButton.addEventListener("click", () => {
    registerPayment(record);
  });

  const editButton = document.createElement("button");
  editButton.className = "edit-button";
  editButton.type = "button";
  editButton.textContent = "Editar";

  editButton.addEventListener("click", () => {
    startEditingRecord(record);
  });

  const deleteButton = document.createElement("button");
  deleteButton.className = "delete-button";
  deleteButton.type = "button";
  deleteButton.textContent = "Eliminar";

  deleteButton.addEventListener("click", () => {
    removeRecord(record.id, record.person);
  });

  actions.append(paymentButton, editButton, deleteButton);

  content.append(titleRow, details, actions);
  card.append(content);

  return card;
}

function renderRecords() {
  const sectorRecords = allRecords.filter(
    record => record.sector === activeSector
  );

  updateSummary(allRecords);

  document.getElementById("sector-count").textContent =
    `${sectorRecords.length} ${
      sectorRecords.length === 1 ? "registro" : "registros"
    }`;

  const fragment = document.createDocumentFragment();

  if (sectorRecords.length === 0) {
    fragment.append(renderEmptyState());
  } else {
    sectorRecords.forEach(record => {
      fragment.append(createRecordCard(record));
    });
  }

  recordsList.replaceChildren(fragment);
}

// ========================================
// LIMPIAR FORMULARIO
// ========================================

function resetRecordForm() {
  recordForm.reset();

  editingRecord = null;

  formTitle.textContent = "Agregar un registro";

  submitRecordButton.innerHTML =
    '<span aria-hidden="true">+</span> Guardar registro';

  cancelEditButton.hidden = true;

  setDateAndTimeToNow();
}

// ========================================
// EDITAR CLIENTE
// ========================================

function startEditingRecord(record) {
  editingRecord = record;

  formTitle.textContent = "Editar registro";
  submitRecordButton.textContent = "Guardar cambios";

  cancelEditButton.hidden = false;

  recordForm.elements.person.value = record.person;
  recordForm.elements.phone.value = record.phone || "";

  recordForm.elements.paid.value = String(record.paid);
  recordForm.elements.owed.value = String(record.owed);

  recordDateInput.value = record.date;
  recordTimeInput.value = record.time;

  setFormMessage("");

  recordForm.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });

  recordForm.elements.person.focus();
}

// ========================================
// GUARDAR CLIENTE O CAMBIOS
// ========================================

async function handleRecordSubmit(event) {
  event.preventDefault();

  setFormMessage("");

  const formData = new FormData(recordForm);

  const person = String(formData.get("person")).trim();
  const phone = String(formData.get("phone") || "").trim();

  const paid = Number(formData.get("paid"));
  const owed = Number(formData.get("owed"));

  if (
    !person ||
    !recordDateInput.value ||
    !recordTimeInput.value
  ) {
    setFormMessage("Completa todos los campos obligatorios.", "error");
    return;
  }

  if (
    !Number.isFinite(paid) ||
    !Number.isFinite(owed) ||
    paid < 0 ||
    owed < 0
  ) {
    setFormMessage(
      "Los valores deben ser números iguales o mayores que cero.",
      "error"
    );
    return;
  }

  const total = paid + owed;

  const data = {
    nombre: person,
    telefono: phone,
    total_cuenta: total,
    fecha: recordDateInput.value,
    hora: recordTimeInput.value
  };

  submitRecordButton.disabled = true;

  try {
    if (editingRecord) {
      await apiRequest(`/api/clientes/${editingRecord.id}`, {
        method: "PUT",
        body: JSON.stringify({
          ...data,
          pagado: paid
        })
      });

      setFormMessage("Cambios guardados correctamente.", "success");

    } else {
      await apiRequest("/api/clientes", {
        method: "POST",
        body: JSON.stringify({
          ...data,
          sector_id: Number(activeSector.split("-")[1]),
          abono_inicial: paid
        })
      });

      setFormMessage("Cliente guardado correctamente en MySQL.", "success");
    }

    resetRecordForm();

    await loadRecords();

  } catch (error) {
    setFormMessage(error.message, "error");
  } finally {
    submitRecordButton.disabled = false;
  }
}

recordForm.addEventListener("submit", handleRecordSubmit);

// ========================================
// REGISTRAR NUEVO ABONO
// ========================================

async function registerPayment(record) {
  const amount = prompt(
    `¿Cuánto dinero abonó ${record.person}?\nSaldo pendiente: ${formatAmount(record.owed)}`
  );

  if (amount === null) return;

  const payment = Number(amount);

  if (!Number.isFinite(payment) || payment <= 0) {
    alert("Escribe un valor válido mayor que cero.");
    return;
  }

  if (payment > Number(record.owed)) {
    alert("El abono no puede superar el saldo pendiente.");
    return;
  }

  try {
    const result = await apiRequest(
      `/api/clientes/${record.id}/pagos`,
      {
        method: "POST",
        body: JSON.stringify({
          monto: payment,
          observacion: "Abono registrado desde la aplicación"
        })
      }
    );

    setFormMessage(result.mensaje, "success");

    await loadRecords();

  } catch (error) {
    alert(error.message);
  }
}

// ========================================
// ELIMINAR CLIENTE
// ========================================

async function removeRecord(id, person) {
  const confirmed = confirm(
    `¿Eliminar el registro de ${person}? Esta acción también eliminará sus pagos y cuenta. No se puede deshacer.`
  );

  if (!confirmed) return;

  try {
    await apiRequest(`/api/clientes/${id}`, {
      method: "DELETE"
    });

    if (editingRecord?.id === id) {
      resetRecordForm();
    }

    setFormMessage("Registro eliminado correctamente.", "success");

    await loadRecords();

  } catch (error) {
    setFormMessage(error.message, "error");
  }
}

// ========================================
// CANCELAR EDICIÓN
// ========================================

cancelEditButton.addEventListener("click", () => {
  resetRecordForm();
  setFormMessage("Edición cancelada.");
});

// ========================================
// INICIALIZAR APLICACIÓN
// ========================================

setDateAndTimeToNow();
checkSession();
