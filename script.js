const DATABASE_NAME = "mi_cuenta_trabajo";
const DATABASE_VERSION = 1;
const RECORD_STORE = "records";
const welcomeScreen = document.getElementById("welcome-screen");
const welcomeButton = document.getElementById("welcome-button");
const adminLoginForm = document.getElementById("admin-login");
const appShell = document.getElementById("app-shell");
const signOutButton = document.getElementById("sign-out");
const SECTORS = [
  { id: "sector-1", name: "Sector 1" },
  { id: "sector-2", name: "Sector 2" },
  { id: "sector-3", name: "Sector 3" },
  { id: "sector-4", name: "Sector 4" },
  { id: "sector-5", name: "Sector 5" }
];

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

let activeSector = SECTORS[0].id;
let editingRecord = null;

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error("Este navegador no permite guardar los registros localmente."));
      return;
    }

    const request = window.indexedDB.open(DATABASE_NAME, DATABASE_VERSION);

    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(RECORD_STORE)) {
        database.createObjectStore(RECORD_STORE, { keyPath: "id" });
      }
    };

    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      resolve(database);
    };

    request.onerror = () => {
      reject(request.error || new Error("No se pudo abrir la base de datos local."));
    };

    request.onblocked = () => {
      reject(new Error("Cierra otras pestañas de esta aplicación e inténtalo de nuevo."));
    };
  });
}

async function runStoreRequest(mode, createRequest) {
  const database = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(RECORD_STORE, mode);
    const store = transaction.objectStore(RECORD_STORE);
    const request = createRequest(store);
    let result;

    request.onsuccess = () => {
      result = request.result;
    };

    request.onerror = () => {
      reject(request.error || new Error("No se pudo completar la operación."));
    };

    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => {
      reject(transaction.error || new Error("No se pudieron guardar los cambios."));
    };
    transaction.onabort = () => {
      reject(transaction.error || new Error("La operación fue cancelada."));
    };
  });
}

function getAllRecords() {
  return runStoreRequest("readonly", (store) => store.getAll());
}

function saveRecord(record) {
  return runStoreRequest("readwrite", (store) => store.add(record));
}

function updateRecord(record) {
  return runStoreRequest("readwrite", (store) => store.put(record));
}

function deleteRecord(id) {
  return runStoreRequest("readwrite", (store) => store.delete(id));
}

function getSectorName(sectorId) {
  return SECTORS.find((sector) => sector.id === sectorId)?.name || "Sector";
}

function formatAmount(amount) {
  return new Intl.NumberFormat("es", {
    maximumFractionDigits: 2
  }).format(amount);
}

function setFormMessage(message, type = "") {
  formMessage.textContent = message;
  formMessage.className = `form-message${type ? ` ${type}` : ""}`;
}

function setDateAndTimeToNow() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");

  recordDateInput.value = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  recordTimeInput.value = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

function setActiveSector(sectorId) {
  if (editingRecord && editingRecord.sector !== sectorId) {
    resetRecordForm();
    setFormMessage("Edición cancelada al cambiar de sector.");
  }

  activeSector = sectorId;
  const sectorName = getSectorName(sectorId);

  sectorTabs.forEach((tab) => {
    const isActive = tab.dataset.sector === sectorId;
    tab.classList.toggle("active", isActive);
    tab.setAttribute("aria-selected", String(isActive));
    tab.tabIndex = isActive ? 0 : -1;
  });

  document.getElementById("sector-panel").setAttribute(
    "aria-labelledby",
    `tab-${sectorId}`
  );
  document.getElementById("active-sector-title").textContent = sectorName;
  document.getElementById("records-sector-name").textContent = sectorName;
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
  sectorCards.find((card) => card.dataset.sectorSelect === activeSector)?.focus();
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
  [
    { label: "Pagó", value: formatAmount(record.paid) },
    { label: "Debe", value: formatAmount(record.owed) },
    { label: "Total de la cuenta", value: formatAmount(record.paid + record.owed) },
    { label: "Fecha y hora", value: `${record.date} · ${record.time}` }
  ].forEach(({ label, value }) => {
    const detail = document.createElement("div");
    detail.className = `record-detail${label === "Total de la cuenta" ? " record-total" : ""}`;
    const detailLabel = document.createElement("span");
    detailLabel.textContent = label;
    const detailValue = document.createElement("strong");
    detailValue.textContent = value;
    detail.append(detailLabel, detailValue);
    details.append(detail);
  });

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

  const editButton = document.createElement("button");
  editButton.className = "edit-button";
  editButton.type = "button";
  editButton.textContent = "Editar";
  editButton.setAttribute("aria-label", `Editar registro de ${record.person}`);
  editButton.addEventListener("click", () => startEditingRecord(record));

  const deleteButton = document.createElement("button");
  deleteButton.className = "delete-button";
  deleteButton.type = "button";
  deleteButton.textContent = "Eliminar";
  deleteButton.setAttribute("aria-label", `Eliminar registro de ${record.person}`);
  deleteButton.addEventListener("click", () => removeRecord(record.id, record.person));

  actions.append(editButton, deleteButton);
  content.append(titleRow, details, actions);
  card.append(content);
  return card;
}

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

function updateSummary(records) {
  const paidTotal = records.reduce((sum, record) => sum + record.paid, 0);
  const owedTotal = records.reduce((sum, record) => sum + record.owed, 0);
  document.getElementById("summary-count").textContent = String(records.length);
  document.getElementById("summary-paid").textContent = formatAmount(paidTotal);
  document.getElementById("summary-owed").textContent = formatAmount(owedTotal);
}

async function renderRecords() {
  try {
    const records = await getAllRecords();
    const sectorRecords = records
      .filter((record) => record.sector === activeSector)
      .sort((first, second) => second.createdAt - first.createdAt);

    updateSummary(records);
    document.getElementById("sector-count").textContent =
      `${sectorRecords.length} ${sectorRecords.length === 1 ? "registro" : "registros"}`;

    const fragment = document.createDocumentFragment();
    if (sectorRecords.length === 0) {
      fragment.append(renderEmptyState());
    } else {
      sectorRecords.forEach((record) => fragment.append(createRecordCard(record)));
    }
    recordsList.replaceChildren(fragment);
  } catch (error) {
    recordsList.replaceChildren();
    setFormMessage(`No se pudieron cargar los registros: ${error.message}`, "error");
  }
}

function resetRecordForm() {
  recordForm.reset();
  editingRecord = null;
  formTitle.textContent = "Agregar un registro";
  submitRecordButton.innerHTML = '<span aria-hidden="true">+</span> Guardar registro';
  cancelEditButton.hidden = true;
  setDateAndTimeToNow();
}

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
  recordForm.scrollIntoView({ behavior: "smooth", block: "start" });
  recordForm.elements.person.focus();
}

async function removeRecord(id, person) {
  if (!window.confirm(`¿Eliminar el registro de ${person}? Esta acción no se puede deshacer.`)) {
    return;
  }

  try {
    if (editingRecord?.id === id) {
      resetRecordForm();
    }
    await deleteRecord(id);
    setFormMessage("Registro eliminado.", "success");
    await renderRecords();
  } catch (error) {
    setFormMessage(`No se pudo eliminar el registro: ${error.message}`, "error");
  }
}

function createRecordId() {
  return window.crypto && typeof window.crypto.randomUUID === "function"
    ? window.crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function handleRecordSubmit(event) {
  event.preventDefault();
  setFormMessage("");

  const formData = new FormData(recordForm);
  const person = String(formData.get("person")).trim();
  const phone = String(formData.get("phone") || "").trim();
  const paid = Number(formData.get("paid"));
  const owed = Number(formData.get("owed"));

  if (!person || !recordDateInput.value || !recordTimeInput.value) {
    setFormMessage("Completa todos los campos obligatorios.", "error");
    return;
  }

  if (!Number.isFinite(paid) || paid < 0 || !Number.isFinite(owed) || owed < 0) {
    setFormMessage("Los valores de pago y saldo deben ser números iguales o mayores que cero.", "error");
    return;
  }

  submitRecordButton.disabled = true;

  try {
    const record = {
      ...(editingRecord || {}),
      id: editingRecord?.id || createRecordId(),
      sector: editingRecord?.sector || activeSector,
      person,
      phone,
      paid,
      owed,
      date: recordDateInput.value,
      time: recordTimeInput.value,
      createdAt: editingRecord?.createdAt || Date.now()
    };

    if (editingRecord) {
      await updateRecord(record);
      resetRecordForm();
      setFormMessage("Cambios guardados.", "success");
    } else {
      await saveRecord(record);
      resetRecordForm();
      setFormMessage("Registro guardado en este dispositivo.", "success");
    }
    await renderRecords();
  } catch (error) {
    setFormMessage(`No se pudo guardar el registro: ${error.message}`, "error");
  } finally {
    submitRecordButton.disabled = false;
  }
}

sectorTabs.forEach((tab, index) => {
  tab.addEventListener("click", () => setActiveSector(tab.dataset.sector));
  tab.addEventListener("keydown", (event) => {
    let nextIndex = index;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % sectorTabs.length;
    if (event.key === "ArrowLeft") nextIndex = (index - 1 + sectorTabs.length) % sectorTabs.length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = sectorTabs.length - 1;
    if (nextIndex === index) return;

    event.preventDefault();
    sectorTabs[nextIndex].focus();
    setActiveSector(sectorTabs[nextIndex].dataset.sector);
  });
});

sectorCards.forEach((card) => {
  card.addEventListener("click", () => openSector(card.dataset.sectorSelect));
});
welcomeButton.addEventListener("click", () => {
  welcomeButton.hidden = true;
  adminLoginForm.hidden = false;
  document.getElementById("admin-email").focus();
});
adminLoginForm.addEventListener("submit", (event) => {
  event.preventDefault();
  welcomeScreen.hidden = true;
  appShell.hidden = false;
  signOutButton.hidden = false;
  adminLoginForm.reset();
  sectorCards[0].focus();
});
signOutButton.addEventListener("click", () => {
  appShell.hidden = true;
  welcomeScreen.hidden = false;
  signOutButton.hidden = true;
  adminLoginForm.hidden = true;
  welcomeButton.hidden = false;
  welcomeButton.focus();
});
backToSectorsButton.addEventListener("click", showSectorPicker);
cancelEditButton.addEventListener("click", () => {
  resetRecordForm();
  setFormMessage("Edición cancelada.");
});
recordForm.addEventListener("submit", handleRecordSubmit);

setDateAndTimeToNow();
